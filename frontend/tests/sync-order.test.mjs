import test from 'node:test';
import assert from 'node:assert/strict';
import { loadService } from './load-service.mjs';

const entry = (id, rank) => ({ id, resourceId: 'task', resource: 'todo', op: 'upsert', payload: { id: 'task', sort_order: rank } });

test('a second drag during sync is flushed before fetching server state', async () => {
  let queue = [entry('first', 1)];
  let acceptFirst;
  const gate = new Promise(resolve => { acceptFirst = resolve; });
  const sent = [];
  const reconciled = [];
  const { processSyncQueue } = loadService('sync', {
    './networkStatus': { getIsOnline: () => true },
    './offlineQueue': {
      getQueue: () => queue,
      useOfflineQueue: { getState: () => ({ queue, removeMany: ids => { queue = queue.filter(item => !ids.includes(item.id)); } }) },
    },
    './todos.api': { todosApi: { sync: async payload => { sent.push(payload); if (sent.length === 1) await gate; return { todos: [], tags: [] }; } } },
    './queryClient': { queryClient: { invalidateQueries: async key => { reconciled.push({ key, queueLength: queue.length, sent: sent.length }); } } },
    '../store/authStore': { useAuthStore: { getState: () => ({ token: 'test' }) } },
  });
  const running = processSyncQueue();
  queue = [entry('second', 0)];
  await processSyncQueue();
  acceptFirst();
  await running;
  assert.deepEqual(sent.map(payload => payload.todos[0].sort_order), [1, 0]);
  assert.deepEqual(queue, []);
  assert.ok(reconciled.every(call => call.queueLength === 0 && call.sent === 2));
});

test('failed ordering sync retains persisted entries for reconnect', async () => {
  let queue = [entry('pending', 0)];
  const { processSyncQueue } = loadService('sync', {
    './networkStatus': { getIsOnline: () => true },
    './offlineQueue': { getQueue: () => queue, useOfflineQueue: { getState: () => ({ queue, removeMany: () => assert.fail('must retain queue') }) } },
    './todos.api': { todosApi: { sync: async () => { throw new Error('Offline'); } } },
    './queryClient': { queryClient: { invalidateQueries: () => assert.fail('must retain local order') } },
    '../store/authStore': { useAuthStore: { getState: () => ({ token: 'test' }) } },
  });
  await processSyncQueue();
  assert.equal(queue[0].payload.sort_order, 0);
});

test('refetching and editing preserve a locally queued order', async () => {
  const todo = { id: 'task', sort_order: 8 };
  const { todosApi } = loadService('todos.api', {
    './api': { api: { get: async url => ({ data: url === '/todos' ? [todo] : todo }), put: async () => ({ data: todo }) } },
    './offlineQueue': { getQueue: () => [entry('queued', 0)] },
  });
  assert.equal((await todosApi.list())[0].sort_order, 0);
  assert.equal((await todosApi.get('task')).sort_order, 0);
  assert.equal((await todosApi.update('task', {})).sort_order, 0);
  assert.deepEqual(await loadService('todos.api', {
    './api': { api: { get: async () => ({ data: null }) } },
    './offlineQueue': { getQueue: () => [] },
  }).todosApi.list(), []);
});

test('completion while an order is saving follows the same queue', async () => {
  const todo = { id: 'task', title: 'Task', user_id: 'user', priority: 'B', status: 'pending', sort_order: 0, tags: [], steps: [] };
  let queue = [entry('order-saving', 0)];
  const cache = new Map([['todos,pending', [todo]]]);
  let flushed = false;
  const { useOfflineTodoOps } = loadService('todos.api.offline', {
    './networkStatus': { getIsOnline: () => true },
    './offlineQueue': { useOfflineQueue: { getState: () => ({
      queue,
      enqueue: mutation => { queue = [mutation]; },
    }) } },
    './todos.api': { todosApi: { complete: () => assert.fail('must serialize behind order sync') } },
    './todoOrder': {},
    './sync': { processSyncQueue: async () => { flushed = true; } },
  });
  const qc = {
    getQueryData: key => cache.get(key.join()),
    setQueryData: (key, update) => cache.set(key.join(), typeof update === 'function' ? update(cache.get(key.join())) : update),
  };
  const completed = await useOfflineTodoOps(qc, 'user').completeTodo('task');
  assert.equal(completed.status, 'completed');
  assert.equal(queue[0].payload.status, 'completed');
  assert.equal(queue[0].payload.sort_order, 0);
  assert.ok(flushed);
});

function offlineOps({ todosApi, pending }) {
  let queue = [];
  const cache = new Map([['todos,pending', pending], ['todos,completed', []]]);
  const { fetchTodos, useOfflineTodoOps } = loadService('todos.api.offline', {
    './networkStatus': { getIsOnline: () => true },
    './offlineQueue': { useOfflineQueue: { getState: () => ({
      queue, enqueue: mutation => { queue = [...queue.filter(m => m.resourceId !== mutation.resourceId), mutation]; },
    }) } },
    './todos.api': { todosApi },
    './todoOrder': {},
    './sync': { processSyncQueue: async () => {} },
  });
  const qc = {
    getQueryData: key => cache.get(key.join()),
    setQueryData: (key, update) => cache.set(key.join(), typeof update === 'function' ? update(cache.get(key.join())) : update),
    removeQueries: ({ queryKey }) => cache.delete(queryKey.join()),
  };
  return {
    ops: useOfflineTodoOps(qc, 'user'), cache, queue: () => queue,
    fetchFull: status => fetchTodos(qc, status),
    fetch: status => fetchTodos(qc, status).then(todos => todos.map(todo => todo.id)),
  };
}
const pendingTask = (extra = {}) => ({ id: 'task', title: 'Task', user_id: 'user', priority: 'B', status: 'pending', tags: [], steps: [], ...extra });

test('undoing a completion before the server answers sends both in order and keeps the task pending', async () => {
  const calls = [];
  let answer;
  const { ops, cache } = offlineOps({ pending: [pendingTask()], todosApi: {
    complete: () => { calls.push('complete'); return new Promise(resolve => { answer = resolve; }); },
    reopen: async () => { calls.push('reopen'); return pendingTask(); },
  } });
  const completing = ops.completeTodo('task');
  const undoing = ops.reopenTodo('task');
  assert.equal(cache.get('todos,pending')[0].status, 'pending');
  await Promise.resolve();
  assert.deepEqual(calls, ['complete']);
  answer(pendingTask({ status: 'completed' }));
  await Promise.all([completing, undoing]);
  assert.deepEqual(calls, ['complete', 'reopen']);
  assert.deepEqual(cache.get('todos,pending').map(todo => todo.status), ['pending']);
  assert.deepEqual(cache.get('todos,completed'), []);
});

test('undoing a completion that fails to save leaves only the reopened task queued', async () => {
  const { ops, queue } = offlineOps({ pending: [pendingTask()], todosApi: {
    complete: async () => { throw new Error('Network'); },
    reopen: () => assert.fail('must follow the queued completion'),
  } });
  await Promise.all([ops.completeTodo('task'), ops.reopenTodo('task')]);
  assert.deepEqual(queue().map(entry => entry.payload.status), ['pending']);
});

test('ticking steps quickly keeps every tick', async () => {
  const steps = ['a', 'b'].map((name, position) => ({ id: name, name, position, completed: false }));
  const { ops, queue } = offlineOps({ pending: [pendingTask({ steps })], todosApi: {} });
  const tick = index => ops.patchTodo('task', todo => ({ steps: todo.steps.map((step, i) => i === index ? { ...step, completed: true } : step) }));
  await Promise.all([tick(0), tick(1)]);
  assert.deepEqual(queue().map(entry => entry.payload.steps.map(step => step.completed)), [[true, true]]);
  await assert.rejects(ops.patchTodo('missing', () => ({})), /missing/);
});

// Holds each list response back until the test releases it.
function lateLists(rows) {
  const release = [];
  return { release: () => release.splice(0).forEach(send => send()), list: ({ status }) => new Promise(resolve => {
    release.push(() => resolve(rows.filter(todo => todo.status === status)));
  }) };
}

test('a list requested before a completion cannot bring the task back', async () => {
  const other = pendingTask({ id: 'other' });
  const { list, release } = lateLists([pendingTask(), other]);
  const { ops, fetch } = offlineOps({ pending: [pendingTask(), other], todosApi: {
    list, complete: async () => pendingTask({ status: 'completed' }),
  } });
  const lists = [fetch('pending'), fetch('completed')];
  await ops.completeTodo('task');
  release();
  assert.deepEqual(await Promise.all(lists), [['other'], ['task']]);
});

test('a step ticked while the list is loading survives the response', async () => {
  const steps = [{ id: 'a', name: 'a', position: 0, completed: false }];
  const { list, release } = lateLists([pendingTask({ steps })]);
  const { ops, cache, fetchFull } = offlineOps({ pending: [pendingTask({ steps })], todosApi: { list } });
  const pending = fetchFull('pending');
  await ops.patchTodo('task', todo => ({ steps: todo.steps.map(step => ({ ...step, completed: true })) }));
  assert.equal(cache.get('todos,pending')[0].steps[0].completed, true);
  release();
  assert.equal((await pending)[0].steps[0].completed, true);
});

test('a list answered while a change is still saving keeps the change', async () => {
  let save;
  const { ops, fetch } = offlineOps({ pending: [pendingTask()], todosApi: {
    list: async ({ status }) => status === 'pending' ? [pendingTask()] : [],
    complete: () => new Promise(resolve => { save = () => resolve(pendingTask({ status: 'completed' })); }),
  } });
  const completing = ops.completeTodo('task');
  assert.deepEqual([await fetch('pending'), await fetch('completed')], [[], ['task']]);
  save();
  await completing;
});

test('a refresh after a failed save keeps the change until it syncs', async () => {
  const { ops, fetch } = offlineOps({ pending: [pendingTask(), pendingTask({ id: 'gone' })], todosApi: {
    list: async ({ status }) => status === 'pending' ? [pendingTask(), pendingTask({ id: 'gone' })] : [],
    complete: async () => { throw new Error('Network'); },
    delete: async () => { throw new Error('Network'); },
  } });
  await ops.completeTodo('task');
  await ops.deleteTodo('gone');
  assert.deepEqual([await fetch('pending'), await fetch('completed')], [[], ['task']]);
});

test('a list requested before a delete or a new task shows neither the old task nor a duplicate', async () => {
  const { list, release } = lateLists([pendingTask()]);
  const { ops, fetch } = offlineOps({ pending: [pendingTask()], todosApi: {
    list, delete: async () => {}, create: async () => pendingTask({ id: 'new' }),
  } });
  const pending = fetch('pending');
  await ops.deleteTodo('task');
  await ops.createTodo({ title: 'New', priority: 'B' });
  release();
  assert.deepEqual(await pending, ['new']);
});

test('a list requested after a change has saved is the server copy', async () => {
  const rows = [pendingTask({ id: 'elsewhere' })];
  const { ops, fetch } = offlineOps({ pending: [pendingTask()], todosApi: {
    list: async () => rows, complete: async () => pendingTask({ status: 'completed' }),
  } });
  await ops.completeTodo('task');
  assert.deepEqual(await fetch('pending'), ['elsewhere']);
});
