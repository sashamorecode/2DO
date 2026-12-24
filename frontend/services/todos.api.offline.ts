import { QueryClient } from '@tanstack/react-query';
import { getIsOnline } from './networkStatus';
import { useOfflineQueue } from './offlineQueue';
import { todosApi, Todo, TodoStep, CreateTodoInput } from './todos.api';
import { Tag } from './tags.api';
import { orderTodoGroup } from './todoOrder';
import { processSyncQueue } from './sync';

/**
 * Offline-aware todo mutations.
 *
 * Each function follows the same pattern:
 * 1. Optimistically update the React Query cache immediately.
 * 2. If online → call the real API.
 * 3. If offline (or the API call fails) → queue a full local snapshot for sync.
 *
 * The local cache/store is always updated first — the UI never waits for the
 * network. This implements the "local-first" principle: the device is always
 * the source of truth for the user's own data.
 *
 * Queued payloads use the server's sync shape and carry the client-generated
 * ID, so the server upserts under the same ID the device uses. There is no ID
 * remapping after sync.
 */

function generateId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Resolve selected tag IDs to Tag objects from the local cache. */
function resolveTags(qc: QueryClient, tagIds?: string[] | null): Tag[] {
  if (!tagIds || tagIds.length === 0) return [];
  const all = qc.getQueryData<Tag[]>(['tags']) ?? [];
  const byId = new Map(all.map((t) => [t.id, t]));
  return tagIds
    .map((id) => byId.get(id))
    .filter((t): t is Tag => t !== undefined);
}

/** Serialize a Todo into the server's SyncTodo shape. */
function toSyncTodo(todo: Todo, tagIds?: string[] | null): Record<string, unknown> {
  return {
    id: todo.id,
    title: todo.title,
    description: todo.description,
    priority: todo.priority,
    ...(todo.sort_order != null && { sort_order: todo.sort_order }),
    deadline: todo.deadline,
    planned_at: todo.planned_at,
    is_private: todo.is_private,
    status: todo.status,
    completed_at: todo.completed_at,
    tag_ids: tagIds ?? todo.tags.map((t) => t.id),
    ...(todo.steps !== undefined && {
      steps: todo.steps.map(({ name, completed }) => ({ name, completed })),
    }),
    client_updated_at: todo.updated_at,
  };
}

function enqueueTodoUpsert(todo: Todo, tagIds?: string[] | null): void {
  useOfflineQueue.getState().enqueue({
    op: 'upsert',
    resource: 'todo',
    resourceId: todo.id,
    payload: toSyncTodo(todo, tagIds),
    clientUpdatedAt: new Date().toISOString(),
  });
}

function enqueueTodoDelete(id: string): void {
  useOfflineQueue.getState().enqueue({
    op: 'delete',
    resource: 'todo',
    resourceId: id,
    payload: null,
    clientUpdatedAt: new Date().toISOString(),
  });
}

function hasQueuedTodo(id: string): boolean {
  return useOfflineQueue.getState().queue.some((entry) => entry.resource === 'todo' && entry.resourceId === id);
}

/** Give replacement steps local IDs until the server returns its own rows. */
function optimisticSteps(steps: CreateTodoInput['steps']): TodoStep[] | undefined {
  if (steps === undefined) return undefined;
  const now = Date.now();
  return steps.map(({ name, completed }, position) => ({
    id: `local-${position}-${now}`,
    name,
    completed,
    position,
  }));
}

/** Create a skeleton Todo for optimistic UI. */
function optimisticTodo(input: CreateTodoInput, userId: string, qc: QueryClient): Todo {
  const now = new Date().toISOString();
  return {
    id: generateId(), // client-side ID — canonical after sync (upsert by ID)
    user_id: userId,
    title: input.title,
    description: input.description ?? '',
    priority: input.priority,
    deadline: input.deadline ?? null,
    planned_at: input.planned_at ?? null,
    is_private: input.is_private ?? false,
    status: 'pending',
    completed_at: null,
    tags: resolveTags(qc, input.tag_ids),
    steps: optimisticSteps(input.steps),
    created_at: now,
    updated_at: now,
  };
}

/** Prepend a todo to the pending list cache. A refetch may have listed it already. */
function prependToPendingCache(qc: QueryClient, todo: Todo): void {
  qc.setQueryData<Todo[]>(['todos', 'pending'], (old) => [todo, ...(old ?? []).filter((t) => t.id !== todo.id)]);
}

/** Remove a todo from all local caches. */
function removeFromCaches(qc: QueryClient, id: string): void {
  qc.setQueryData<Todo[]>(['todos', 'pending'], (old) => (old ?? []).filter((t) => t.id !== id));
  qc.setQueryData<Todo[]>(['todos', 'completed'], (old) => (old ?? []).filter((t) => t.id !== id));
  qc.removeQueries({ queryKey: ['todo', id] });
}

/** Update a todo in-place across caches. */
function updateInCaches(qc: QueryClient, updated: Todo): void {
  const updater = (old: Todo[] | undefined) =>
    (old ?? []).map((t) => (t.id === updated.id ? updated : t));
  qc.setQueryData<Todo[]>(['todos', 'pending'], updater);
  qc.setQueryData<Todo[]>(['todos', 'completed'], updater);
  qc.setQueryData<Todo>(['todo', updated.id], updated);
}

function findInCaches(qc: QueryClient, id: string): Todo | undefined {
  return (
    qc.getQueryData<Todo>(['todo', id]) ??
    qc.getQueryData<Todo[]>(['todos', 'pending'])?.find((t) => t.id === id) ??
    qc.getQueryData<Todo[]>(['todos', 'completed'])?.find((t) => t.id === id)
  );
}

type TodoPatch = Partial<Pick<Todo, 'steps' | 'planned_at'>>;

// Completions still waiting for the server, so an undo can follow them in order.
const completionsInFlight = new Map<string, Promise<Todo>>();

interface TodoWrite {
  id: string;
  endedAt: number;
}

// Counts finished writes, so a list read can tell which ones it overlapped.
let writeClock = 0;
const writes = new Set<TodoWrite>();

async function trackWrite<T>(id: string, run: (write: TodoWrite) => Promise<T>): Promise<T> {
  const write = { id, endedAt: Infinity };
  writes.add(write);
  try {
    return await run(write);
  } finally {
    write.endedAt = ++writeClock;
  }
}

function queuedTodoOps(): Array<[string, 'upsert' | 'delete']> {
  return useOfflineQueue.getState().queue
    .filter((entry) => entry.resource === 'todo')
    .map((entry) => [entry.resourceId, entry.op]);
}

/**
 * Fetch one of the user's lists. The response may predate a change made on this
 * device while it was loading, or one the server has not accepted yet, so those
 * tasks keep their local copy. Otherwise a ticked task would come back.
 */
export async function fetchTodos(qc: QueryClient, status: Todo['status']): Promise<Todo[]> {
  const startedAt = writeClock;
  const queuedAtStart = queuedTodoOps();
  const server = await todosApi.list({ status });
  const queued = new Map([...queuedAtStart, ...queuedTodoOps()]);
  const changedIds = new Set([
    ...queued.keys(),
    ...[...writes].filter((write) => write.endedAt > startedAt).map((write) => write.id),
  ]);

  const cached = [
    ...(qc.getQueryData<Todo[]>(['todos', 'pending']) ?? []),
    ...(qc.getQueryData<Todo[]>(['todos', 'completed']) ?? []),
  ];
  const local = new Map<string, Todo>();
  for (const id of changedIds) {
    const todo = cached.find((t) => t.id === id) ?? qc.getQueryData<Todo>(['todo', id]);
    if (todo) local.set(id, todo);
  }

  const listed = new Set(server.map((todo) => todo.id));
  return [
    ...[...local.values()].filter((todo) => !listed.has(todo.id)),
    ...server
      // With no local copy the task was deleted here, unless a queued edit outlived the cache.
      .filter((todo) => !changedIds.has(todo.id) || local.has(todo.id) || queued.get(todo.id) === 'upsert')
      .map((todo) => local.get(todo.id) ?? todo),
  ].filter((todo) => todo.status === status);
}

export interface OfflineTodoOps {
  createTodo: (input: CreateTodoInput) => Promise<Todo>;
  updateTodo: (id: string, input: CreateTodoInput) => Promise<Todo>;
  deleteTodo: (id: string) => Promise<void>;
  completeTodo: (id: string) => Promise<Todo>;
  reopenTodo: (id: string) => Promise<Todo>;
  patchTodo: (id: string, patch: (todo: Todo) => TodoPatch) => Promise<void>;
  reorderTodos: (orderedIds: string[]) => Promise<void>;
  refreshPendingCount: () => void;
}

/**
 * Hook that returns offline-aware todo mutation functions.
 * Needs access to QueryClient (from React context) and the user ID.
 */
export function useOfflineTodoOps(qc: QueryClient, userId: string): OfflineTodoOps {
  function refreshPendingCount(): void {
    // Triggered by components to update sync badge.
    // The offline store already tracks this; just re-sync counts.
  }

  async function createTodo(input: CreateTodoInput): Promise<Todo> {
    const optimistic = optimisticTodo(input, userId, qc);
    prependToPendingCache(qc, optimistic);

    if (getIsOnline()) {
      return trackWrite(optimistic.id, async (write) => {
        try {
          const server = await todosApi.create(input);
          // Replace the optimistic todo with the server version.
          write.id = server.id;
          removeFromCaches(qc, optimistic.id);
          prependToPendingCache(qc, server);
          qc.setQueryData(['todo', server.id], server);
          return server;
        } catch {
          // API failed — keep optimistic copy and queue.
          enqueueTodoUpsert(optimistic, input.tag_ids);
          return optimistic;
        }
      });
    } else {
      enqueueTodoUpsert(optimistic, input.tag_ids);
      return optimistic;
    }
  }

  async function updateTodo(id: string, input: CreateTodoInput): Promise<Todo> {
    const existing = findInCaches(qc, id);
    const now = new Date().toISOString();

    const optimistic: Todo = {
      id,
      user_id: existing?.user_id ?? userId,
      title: input.title,
      description: input.description ?? existing?.description ?? '',
      priority: input.priority,
      sort_order: existing?.sort_order,
      deadline: input.deadline ?? null,
      planned_at: input.planned_at ?? null,
      is_private: input.is_private ?? false,
      status: existing?.status ?? 'pending',
      completed_at: existing?.completed_at ?? null,
      tags: resolveTags(qc, input.tag_ids),
      steps: input.steps === undefined ? existing?.steps : optimisticSteps(input.steps),
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };

    updateInCaches(qc, optimistic);

    // An order snapshot may already be in flight. Coalesce later edits into
    // its queue so that snapshot cannot restore older task content/status.
    if (hasQueuedTodo(id)) {
      enqueueTodoUpsert(optimistic, input.tag_ids);
      await processSyncQueue();
      return optimistic;
    }

    if (getIsOnline()) {
      try {
        const server = await todosApi.update(id, input);
        updateInCaches(qc, server);
        return server;
      } catch {
        enqueueTodoUpsert(optimistic, input.tag_ids);
        return optimistic;
      }
    } else {
      enqueueTodoUpsert(optimistic, input.tag_ids);
      return optimistic;
    }
  }

  async function deleteTodo(id: string): Promise<void> {
    removeFromCaches(qc, id);

    if (hasQueuedTodo(id)) {
      enqueueTodoDelete(id);
      await processSyncQueue();
      return;
    }

    if (getIsOnline()) {
      try {
        await todosApi.delete(id);
      } catch {
        enqueueTodoDelete(id);
      }
    } else {
      enqueueTodoDelete(id);
    }
  }

  async function completeTodo(id: string): Promise<Todo> {
    // Optimistically move from pending → completed.
    const pending = qc.getQueryData<Todo[]>(['todos', 'pending'])?.find((t) => t.id === id) ?? null;

    qc.setQueryData<Todo[]>(['todos', 'pending'], (old) =>
      (old ?? []).filter((t) => t.id !== id)
    );

    let completed: Todo | null = null;
    if (pending) {
      completed = {
        ...pending,
        status: 'completed',
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      qc.setQueryData<Todo[]>(['todos', 'completed'], (old) => [completed!, ...(old ?? [])]);
      qc.setQueryData<Todo>(['todo', id], completed);
    }

    if (!completed) {
      // Nothing to complete locally — let the server be the judge when online.
      if (getIsOnline()) {
        return todosApi.complete(id);
      }
      throw new Error('todo not found');
    }

    if (hasQueuedTodo(id)) {
      enqueueTodoUpsert(completed);
      await processSyncQueue();
      return completed;
    }

    if (getIsOnline()) {
      const request = todosApi.complete(id);
      completionsInFlight.set(id, request);
      try {
        const server = await request;
        // An undo may have moved the task back while this was in flight.
        if (qc.getQueryData<Todo[]>(['todos', 'completed'])?.some((t) => t.id === id)) updateInCaches(qc, server);
        return server;
      } catch {
        enqueueTodoUpsert(completed);
        return completed;
      } finally {
        completionsInFlight.delete(id);
      }
    } else {
      enqueueTodoUpsert(completed);
      return completed;
    }
  }

  async function reopenTodo(id: string): Promise<Todo> {
    const completed =
      qc.getQueryData<Todo[]>(['todos', 'completed'])?.find((t) => t.id === id) ?? null;

    qc.setQueryData<Todo[]>(['todos', 'completed'], (old) =>
      (old ?? []).filter((t) => t.id !== id)
    );

    let reopened: Todo | null = null;
    if (completed) {
      reopened = {
        ...completed,
        status: 'pending',
        completed_at: null,
        updated_at: new Date().toISOString(),
      };
      qc.setQueryData<Todo[]>(['todos', 'pending'], (old) => [reopened!, ...(old ?? [])]);
      qc.setQueryData<Todo>(['todo', id], reopened);
    }

    if (!reopened) {
      if (getIsOnline()) {
        return todosApi.reopen(id);
      }
      throw new Error('todo not found');
    }

    // completeTodo reports and queues its own failure; only the order matters here.
    await completionsInFlight.get(id)?.catch(() => {});

    if (hasQueuedTodo(id)) {
      enqueueTodoUpsert(reopened);
      await processSyncQueue();
      return reopened;
    }

    if (getIsOnline()) {
      try {
        const server = await todosApi.reopen(id);
        updateInCaches(qc, server);
        return server;
      } catch {
        enqueueTodoUpsert(reopened);
        return reopened;
      }
    } else {
      enqueueTodoUpsert(reopened);
      return reopened;
    }
  }

  // Goes through the queue rather than PUT: rapid taps coalesce into the latest
  // snapshot, so an earlier response cannot untick a step ticked after it.
  // Never cancel list fetches here: that restores the list as it was before the
  // fetch, which is empty just after launch. fetchTodos keeps the change instead.
  async function patchTodo(id: string, patch: (todo: Todo) => TodoPatch): Promise<void> {
    const todo = qc.getQueryData<Todo[]>(['todos', 'pending'])?.find((t) => t.id === id);
    if (!todo) throw new Error(`Cannot change task ${id}: it is not in the pending list`);
    const updated = { ...todo, ...patch(todo), updated_at: new Date().toISOString() };
    updateInCaches(qc, updated);
    enqueueTodoUpsert(updated);
    if (getIsOnline()) await processSyncQueue();
  }

  async function reorderTodos(orderedIds: string[]): Promise<void> {
    // Queue all ranks as one sync batch. Queue entries survive restarts and
    // coalesce during repeated drags.
    const updates = orderTodoGroup(qc.getQueryData<Todo[]>(['todos', 'pending']) ?? [], orderedIds);
    const now = new Date().toISOString();
    for (const todo of updates) {
      const updated = { ...todo, updated_at: now };
      updateInCaches(qc, updated);
      enqueueTodoUpsert(updated);
    }
    if (updates.length > 0 && getIsOnline()) await processSyncQueue();
  }

  return {
    createTodo,
    updateTodo: (id, input) => trackWrite(id, () => updateTodo(id, input)),
    deleteTodo: (id) => trackWrite(id, () => deleteTodo(id)),
    completeTodo: (id) => trackWrite(id, () => completeTodo(id)),
    reopenTodo: (id) => trackWrite(id, () => reopenTodo(id)),
    patchTodo: (id, patch) => trackWrite(id, () => patchTodo(id, patch)),
    reorderTodos,
    refreshPendingCount,
  };
}
