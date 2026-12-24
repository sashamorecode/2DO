import Animated, { LayoutAnimationConfig, LinearTransition } from 'react-native-reanimated';
import { disclosureEnter, disclosureExit, easeOut, gentleEnter, gentleExit, gentleLayout, listLayout, rowEnter } from '../../constants/motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { completionLayout, completionExit, completionEnter, countEnter } from '../../components/completion/CompletionLayout';
import { AppDialog } from '../../services/appDialog';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  AccessibilityInfo,
  findNodeHandle,
  Platform,
} from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  PartyPopper,
  Users as UsersIcon,
  CalendarDays,
  CheckCircle2,
  SlidersHorizontal,
  WifiOff,
  CloudOff,
} from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { ChristmasArtwork } from '../../components/theme/ChristmasArtwork';
import { LoadState } from '../../components/ui/LoadState';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Avatar } from '../../components/ui/Avatar';
import { Screen } from '../../components/ui/Screen';
import { TodoCard } from '../../components/todo/TodoCard';
import { FinishedRow } from '../../components/todo/FinishedRow';
import { FocusBanner } from '../../components/todo/FocusBanner';
import { QuickAdd, QuickTask } from '../../components/todo/QuickAdd';
import { todosApi, Todo } from '../../services/todos.api';
import { feedApi, FriendFeedItem } from '../../services/feed.api';
import { tagsApi, Tag } from '../../services/tags.api';
import { BodyDoubleSession } from '../../services/bodyDouble.api';
import { useAuthStore } from '../../store/authStore';
import { PRIORITIES, PRIORITY_ORDER } from '../../constants/priorities';
import { SessionCard } from '../../components/bodyDouble/SessionCard';
import { doDateInDays, formatDateTimeInTimeZone } from '../../services/timezone';
import { useOfflineStore } from '../../store/offlineStore';
import { fetchTodos, useOfflineTodoOps } from '../../services/todos.api.offline';
import { sortTodoGroup } from '../../services/todoOrder';
import { ReorderableTaskBoard } from '../../components/todo/ReorderableTaskBoard';
import { countDoneOn, isTodoForToday } from '../../services/todoDates';
import { rankForFocus } from '../../services/focus';
import { useFocusStore } from '../../store/focusStore';
import { useTodayKey } from '../../hooks/useTodayKey';
import { useBodyDoubleSessions } from '../../hooks/useBodyDoubleSessions';

type PrimaryTab = 'mine' | 'friends';
type SecondaryTab = 'active' | 'today' | 'calendar' | 'done';
type UrgencyFilter = 'all' | 'A' | 'B' | 'C';

interface TaskItem {
  todo: Todo;
  owner?: FriendFeedItem['user'];
}

interface PokeTaskInput {
  todoId: string;
  ownerName?: string | null;
  title: string;
}

interface CalendarSection {
  key: string;
  title: string;
  subtitle: string;
  data: TaskItem[];
}

export default function TasksScreen() {
  const reduced = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const showArtwork = width >= 380 && fontScale <= 1.2;
  const queryClient = useQueryClient();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const timezone = user?.timezone;
  const todayKey = useTodayKey(timezone);

  const isOnline = useOfflineStore((s) => s.isOnline);
  const pendingChanges = useOfflineStore((s) => s.pendingChanges);

  // Offline-aware todo operations (local-first: cache updated before API call).
  const offlineOps = useOfflineTodoOps(queryClient, user?.id ?? '');

  const taskHeadingRef = useRef<View>(null);
  const [notice, setNotice] = useState<{ message: string; undoId?: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);
  // The row the user acted on is gone, so move screen reader focus somewhere stable.
  function announceTaskAction(message: string, undoId?: string) {
    setNotice({ message, undoId });
    requestAnimationFrame(() => {
      if (Platform.OS === 'web') {
        (taskHeadingRef.current as unknown as { focus?: () => void })?.focus?.();
      } else {
        const target = findNodeHandle(taskHeadingRef.current);
        if (target) AccessibilityInfo.setAccessibilityFocus(target);
        AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
      }
    });
  }

  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>('mine');
  const [secondaryTab, setSecondaryTab] = useState<SecondaryTab>('active');
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>('all');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [filterVisible, setFilterVisible] = useState(false);

  const tagsQuery = useQuery({
    queryKey: ['tags'],
    queryFn: () => tagsApi.list(),
    enabled: primaryTab === 'mine',
  });

  const myPendingQuery = useQuery({
    queryKey: ['todos', 'pending'],
    queryFn: ({ client }) => fetchTodos(client, 'pending'),
    enabled: primaryTab === 'mine' && secondaryTab !== 'done',
  });

  const myDoneQuery = useQuery({
    queryKey: ['todos', 'completed'],
    queryFn: ({ client }) => fetchTodos(client, 'completed'),
    // Also feeds the count of what got done today.
    enabled: primaryTab === 'mine',
  });

  const friendsPendingQuery = useQuery({
    queryKey: ['feed', 'pending'],
    queryFn: () => feedApi.get({ status: 'pending' }),
    enabled: primaryTab === 'friends' && secondaryTab !== 'done' && isOnline,
    refetchInterval: 30_000,
  });

  const friendsDoneQuery = useQuery({
    queryKey: ['feed', 'completed'],
    queryFn: () => feedApi.get({ status: 'completed' }),
    enabled: primaryTab === 'friends' && secondaryTab === 'done' && isOnline,
    refetchInterval: 30_000,
  });

  const bodyDoubleSessionsQuery = useBodyDoubleSessions(secondaryTab === 'calendar');

  const completeMutation = useMutation({
    mutationFn: (id: string) => {
      const todo = queryClient.getQueryData<Todo[]>(['todos', 'pending'])?.find((item) => item.id === id);
      const sync = offlineOps.completeTodo(id);
      // The local cache changes synchronously, before synchronization finishes.
      if (todo) announceTaskAction(`Completed ${todo.title}`, id);
      useFocusStore.getState().stopFor(id);
      return sync;
    },
    onError: () => AppDialog.alert("Couldn't complete task", 'Please refresh the list and try again.'),
  });

  const reopenMutation = useMutation({
    mutationFn: (id: string) => {
      const todo = queryClient.getQueryData<Todo[]>(['todos', 'completed'])?.find((item) => item.id === id);
      const sync = offlineOps.reopenTodo(id);
      if (todo) announceTaskAction(`Reactivated ${todo.title}. Find it in Active.`);
      return sync;
    },
    onError: () => AppDialog.alert("Couldn't reactivate task", 'Please refresh the list and try again.'),
  });

  const stepMutation = useMutation({
    mutationFn: ({ todo, index }: { todo: Todo; index: number }) => offlineOps.patchTodo(todo.id, (current) => ({
      steps: current.steps?.map((step, position) => position === index ? { ...step, completed: true } : step),
    })),
    onError: () => AppDialog.alert("Couldn't save that step", 'Please refresh the list and try again.'),
  });

  function saveQuickTask({ title, priority, day }: QuickTask) {
    return offlineOps.createTodo({
      title,
      priority,
      planned_at: day ? doDateInDays(day === 'today' ? 0 : 1, timezone) : null,
    });
  }

  // Stays on the field so several thoughts can be saved in a row.
  function addQuickTask(task: QuickTask) {
    setNotice({ message: `Added ${task.title}` });
    void saveQuickTask(task).catch(() => AppDialog.alert("Couldn't add task", `"${task.title}" was not saved. Please try again.`));
  }

  async function openQuickTaskDetails(task: QuickTask | null) {
    if (!task) {
      router.push('/(app)/todo/new');
      return;
    }
    try {
      const created = await saveQuickTask(task);
      router.push(`/(app)/todo/${created.id}`);
    } catch {
      AppDialog.alert("Couldn't add task", `"${task.title}" was not saved. Please try again.`);
    }
  }

  const pokeMutation = useMutation({
    mutationFn: ({ todoId }: PokeTaskInput) => todosApi.poke(todoId),
    onSuccess: (data, variables) => {
      const ownerName = variables.ownerName ?? 'your friend';
      if (data.delivered === false) {
        AppDialog.alert(
          'Poke not delivered',
          `${ownerName}'s notifications may be off, so the poke couldn't be sent.`
        );
        return;
      }
      AppDialog.alert('Poke sent', `${ownerName} got a reminder for "${variables.title}".`);
    },
    onError: (error: any) => {
      AppDialog.alert('Error', error?.response?.data?.error ?? 'Could not send poke');
    },
  });

  const myPending = myPendingQuery.data ?? [];
  const myDone = myDoneQuery.data ?? [];
  const friendsPending = friendsPendingQuery.data ?? [];
  const friendsDone = friendsDoneQuery.data ?? [];
  const tags = tagsQuery.data ?? [];
  const pokingTodoId = pokeMutation.isPending ? pokeMutation.variables?.todoId ?? null : null;

  const myPendingFiltered = useMemo(
    () => filterTodos(myPending, urgencyFilter, selectedTagIds),
    [myPending, urgencyFilter, selectedTagIds]
  );

  const myDoneFiltered = useMemo(
    () => filterTodos(myDone, urgencyFilter, selectedTagIds),
    [myDone, urgencyFilter, selectedTagIds]
  );

  const myVisiblePending = useMemo(
    () => secondaryTab === 'today'
      ? myPendingFiltered.filter((todo) => isTodoForToday(todo, todayKey, timezone))
      : myPendingFiltered,
    [myPendingFiltered, secondaryTab, todayKey, timezone]
  );

  const importanceGroups = useMemo(
    () =>
      PRIORITY_ORDER.map((priority) => ({
        priority,
        meta: PRIORITIES[priority],
        data: sortTodoGroup(myVisiblePending.filter((todo) => todo.priority === priority)),
      })).filter((group) => group.data.length > 0),
    [myVisiblePending]
  );

  // Suggest from everything, not the filtered view: this is about what matters next.
  const suggestion = useMemo(() => rankForFocus(myPending, todayKey, timezone)[0], [myPending, todayKey, timezone]);
  const doneToday = useMemo(() => countDoneOn(myDone, todayKey, timezone), [myDone, todayKey, timezone]);

  const friendsActiveGroups = useMemo(
    () => friendsPending
      .map((entry) => secondaryTab === 'today'
        ? { ...entry, todos: entry.todos.filter((todo) => isTodoForToday(todo, todayKey, timezone)) }
        : entry)
      .filter((entry) => entry.todos.length > 0),
    [friendsPending, secondaryTab, todayKey, timezone]
  );

  const myCalendarSections = useMemo(
    () => buildCalendarSections(myPendingFiltered.map((todo) => ({ todo })), todayKey, timezone),
    [myPendingFiltered, todayKey, timezone]
  );

  const friendsCalendarSections = useMemo(
    () => buildCalendarSections(flattenFeed(friendsPending), todayKey, timezone),
    [friendsPending, todayKey, timezone]
  );

  // Build session calendar sections for body doubling
  const sessionCalendarSections = useMemo(() => {
    const sessions = bodyDoubleSessionsQuery.data ?? [];
    if (sessions.length === 0) return [];

    const groups = new Map<string, { data: BodyDoubleSession[]; sortTime: number; title: string; subtitle: string }>();

    for (const session of sessions) {
      const { key, ...group } = getCalendarGroup(session.scheduled_at, todayKey, timezone, '');

      if (!groups.has(key)) {
        groups.set(key, { data: [], ...group });
      }

      groups.get(key)?.data.push(session);
    }

    return [...groups.entries()]
      .sort((left, right) => left[1].sortTime - right[1].sortTime)
      .map(([key, value]) => ({
        key: `bd-${key}`,
        title: value.title,
        subtitle: value.subtitle,
        data: value.data,
      }));
  }, [bodyDoubleSessionsQuery.data, todayKey, timezone]);

  const friendDoneItems = useMemo(
    () =>
      flattenFeed(friendsDone).sort(
        (left, right) => getCompletionTime(right.todo) - getCompletionTime(left.todo)
      ),
    [friendsDone]
  );

  const openFriendTodo = useCallback(
    (todo: Todo) => router.push(`/(app)/todo/friend/${todo.id}`),
    [router]
  );

  const title = primaryTab === 'mine' ? 'My Tasks' : 'Friends’ Tasks';
  const filterCount = (urgencyFilter === 'all' ? 0 : 1) + selectedTagIds.length;
  const clearFilters = () => { setUrgencyFilter('all'); setSelectedTagIds([]); };
  const activeQuery = primaryTab === 'mine'
    ? (secondaryTab === 'done' ? myDoneQuery : myPendingQuery)
    : (secondaryTab === 'done' ? friendsDoneQuery : friendsPendingQuery);
  const hasData = activeQuery.data !== undefined;
  const blocked = !hasData && (activeQuery.isPending || activeQuery.isError);
  const filteredEmpty = filterCount > 0 ? (
    <EmptyState
      icon={<SlidersHorizontal size={32} color={colors.accentLight} />}
      title="No tasks match these filters"
      description="Try clearing your filters to see the rest of your tasks."
      action={<Button title="Clear filters" variant="secondary" onPress={clearFilters} />}
    />
  ) : undefined;
  const todayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: timezone }).format(new Date());

  const onRefresh = () => {
    if (secondaryTab === 'calendar') bodyDoubleSessionsQuery.refetch();
    if (primaryTab === 'mine' && secondaryTab === 'done') {
      myDoneQuery.refetch();
      return;
    }

    if (primaryTab === 'mine') {
      tagsQuery.refetch();
      myPendingQuery.refetch();
      myDoneQuery.refetch();
      return;
    }

    if (secondaryTab === 'done') {
      friendsDoneQuery.refetch();
      return;
    }

    friendsPendingQuery.refetch();
  };

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Animated.ScrollView
        layout={reduced ? undefined : LinearTransition.duration(220).easing(easeOut)}
        style={{ flexGrow: 0, maxHeight: '60%' }}
        contentContainerStyle={styles.header}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          {showArtwork ? <ChristmasArtwork width={46} /> : null}
          <View style={styles.headerText}>
            <View ref={taskHeadingRef} accessible accessibilityRole="header" accessibilityLabel={`${title}, ${todayLabel}`} tabIndex={-1}>
              <Text style={styles.headerTitle} numberOfLines={1}>{todayLabel}</Text>
            </View>
            {!isOnline ? (
              <View style={styles.statusRow}>
                <WifiOff size={12} color={colors.warning} strokeWidth={2.5} />
                <Text style={[styles.statusText, { color: colors.warning }]}>Offline</Text>
              </View>
            ) : pendingChanges > 0 ? (
              <View style={styles.statusRow}>
                <CloudOff size={12} color={colors.accentLight} strokeWidth={2.5} />
                <Text style={[styles.statusText, { color: colors.accentLight }]}>{pendingChanges} to sync</Text>
              </View>
            ) : primaryTab === 'mine' && doneToday > 0 ? (
              <View style={styles.statusRow}>
                <CheckCircle2 size={12} color={colors.success} strokeWidth={2.5} />
                <Text style={[styles.statusText, { color: colors.success }]}>{doneToday} done today</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.ownerSwitch}>
            {([['mine', 'Mine', 'My Tasks'], ['friends', 'Friends', 'Friends’ Tasks']] as const).map(([value, label, name]) => (
              <TouchableOpacity
                key={value}
                accessibilityRole="tab"
                accessibilityLabel={name}
                accessibilityState={{ selected: primaryTab === value }}
                onPress={() => setPrimaryTab(value)}
                style={[styles.ownerOption, primaryTab === value && styles.ownerOptionActive]}
              >
                <Text style={[styles.ownerLabel, primaryTab === value && { color: colors.text }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.viewRow}>
          {([['active', 'Active'], ['today', 'Today'], ['calendar', 'Calendar'], ['done', 'Done']] as const).map(([value, label]) => (
            <TouchableOpacity
              key={value}
              accessibilityRole="tab"
              accessibilityState={{ selected: secondaryTab === value }}
              onPress={() => setSecondaryTab(value)}
              style={[styles.viewTab, secondaryTab === value && styles.viewTabActive]}
            >
              <Text style={[styles.viewLabel, secondaryTab === value && { color: colors.accent }]}>{label}</Text>
            </TouchableOpacity>
          ))}
          {primaryTab === 'mine' ? (
            <TouchableOpacity
              onPress={() => setFilterVisible((prev) => !prev)}
              style={styles.filterToggle}
              accessibilityRole="button"
              accessibilityLabel={filterCount ? `Filters, ${filterCount} on` : 'Filter'}
              accessibilityState={{ expanded: filterVisible }}
            >
              <SlidersHorizontal size={18} color={filterVisible || filterCount ? colors.accent : colors.textMuted} />
              {filterCount ? <Text style={styles.filterCount}>{filterCount}</Text> : null}
            </TouchableOpacity>
          ) : null}
        </View>

        {primaryTab === 'mine' && filterVisible ? (
          <Animated.View
            entering={reduced ? gentleEnter : disclosureEnter}
            exiting={reduced ? gentleExit : disclosureExit}
          >
            <FilterBar
              urgencyFilter={urgencyFilter}
              onUrgencyFilter={setUrgencyFilter}
              selectedTagIds={selectedTagIds}
              tags={tags}
              onToggleTag={(tagId) =>
                setSelectedTagIds((prev) =>
                  prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
                )
              }
              onClear={filterCount ? clearFilters : undefined}
            />
          </Animated.View>
        ) : null}
        {primaryTab === 'mine' && secondaryTab !== 'done' ? (
          <QuickAdd
            defaultDay={secondaryTab === 'today' ? 'today' : null}
            onAdd={addQuickTask}
            onDetails={(task) => { void openQuickTaskDetails(task); }}
          />
        ) : null}
        {hasData && activeQuery.isError ? (
          <LoadState title="Couldn't refresh tasks" description="Showing your saved tasks." onRetry={() => { void activeQuery.refetch(); }} />
        ) : null}
      </Animated.ScrollView>

      <Animated.View
        layout={reduced ? undefined : LinearTransition.duration(220).easing(easeOut)}
        style={{ flex: 1, minHeight: 0 }}
      >
        {blocked ? (
          <LoadState
            loading={isOnline && activeQuery.isPending && !activeQuery.isPaused}
            title={!isOnline ? 'No saved tasks to show offline' : activeQuery.isError ? "Couldn't load tasks" : 'Loading tasks…'}
            description={!isOnline ? 'Reconnect to load this list. You can still create your own tasks offline.' : activeQuery.isError ? 'Your tasks have not been changed.' : undefined}
            onRetry={isOnline && activeQuery.isError ? () => { void activeQuery.refetch(); } : undefined}
          />
        ) : null}
        {!blocked && <>
        {primaryTab === 'mine' && (secondaryTab === 'active' || secondaryTab === 'today') ? (
          <ReorderableTaskBoard
            groups={importanceGroups}
            loading={myPendingQuery.isLoading}
            onRefresh={onRefresh}
            onComplete={(id) => completeMutation.mutate(id)}
            onPress={(todo) => router.push(`/(app)/todo/${todo.id}`)}
            onReorder={(ids) => { void offlineOps.reorderTodos(ids); }}
            onCompleteStep={(todo, index) => stepMutation.mutate({ todo, index })}
            header={<FocusBanner suggestion={suggestion} onOpen={(id) => router.push({ pathname: '/(app)/focus', params: { todoId: id } })} />}
            empty={filteredEmpty ?? (
              <EmptyState
                icon={<PartyPopper size={32} color={colors.accentLight} strokeWidth={1.8} />}
                title={secondaryTab === 'today' ? 'Nothing left for today' : 'All clear'}
                description={doneToday > 0
                  ? `${doneToday} done today. That counts.`
                  : secondaryTab === 'today'
                    ? 'Anything planned, due or late shows up here.'
                    : 'Type a thought above and it will land here.'}
              />
            )}
          />
        ) : null}

        {primaryTab === 'friends' && (secondaryTab === 'active' || secondaryTab === 'today') ? (
          <>
            {!isOnline ? (
              <View style={styles.offlineBanner}>
                <WifiOff size={16} color={colors.warning} strokeWidth={2.2} />
                <Text style={styles.offlineBannerText}>You're offline — friends' tasks can't be loaded.</Text>
              </View>
            ) : null}
            <FriendsBoard
              todayOnly={secondaryTab === 'today'}
              feed={friendsActiveGroups}
              loading={friendsPendingQuery.isLoading}
              onRefresh={onRefresh}
              onPress={openFriendTodo}
              pokingTodoId={pokingTodoId}
              onPoke={(todoId, ownerName, title) => pokeMutation.mutate({ todoId, ownerName, title })}
            />
          </>
        ) : null}

        {primaryTab === 'mine' && secondaryTab === 'calendar' ? (
          <CalendarBoard
            empty={filteredEmpty}
            sections={myCalendarSections}
            loading={myPendingQuery.isLoading || bodyDoubleSessionsQuery.isLoading}
            onRefresh={onRefresh}
            onComplete={(id) => completeMutation.mutate(id)}
            onCompleteStep={(todo, index) => stepMutation.mutate({ todo, index })}
            onPress={(todo) => router.push(`/(app)/todo/${todo.id}`)}
            sessionSections={sessionCalendarSections}
          />
        ) : null}

        {primaryTab === 'friends' && secondaryTab === 'calendar' ? (
          <CalendarBoard
            sections={friendsCalendarSections}
            loading={friendsPendingQuery.isLoading || bodyDoubleSessionsQuery.isLoading}
            onRefresh={onRefresh}
            readOnly
            onPress={openFriendTodo}
            pokingTodoId={pokingTodoId}
            onPoke={(item) =>
              pokeMutation.mutate({
                todoId: item.todo.id,
                ownerName: item.owner?.username,
                title: item.todo.title,
              })
            }
            sessionSections={sessionCalendarSections}
          />
        ) : null}

        {primaryTab === 'mine' && secondaryTab === 'done' ? (
          <DoneBoard
            empty={filteredEmpty}
            items={myDoneFiltered.map((todo) => ({ todo }))}
            loading={myDoneQuery.isLoading}
            onRefresh={onRefresh}
            onReopen={(id) => reopenMutation.mutate(id)}
            onPress={(todo) => router.push(`/(app)/todo/${todo.id}`)}
          />
        ) : null}

        {primaryTab === 'friends' && secondaryTab === 'done' ? (
          <DoneBoard
            items={friendDoneItems}
            loading={friendsDoneQuery.isLoading}
            onRefresh={onRefresh}
            readOnly
            onPress={openFriendTodo}
          />
        ) : null}
        </>}
        {notice ? (
          <Animated.View
            entering={reduced ? gentleEnter : disclosureEnter}
            exiting={reduced ? gentleExit : disclosureExit}
            accessibilityLiveRegion="polite"
            style={styles.notice}
          >
            <Text style={styles.noticeText} numberOfLines={1}>{notice.message}</Text>
            {notice.undoId ? (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => reopenMutation.mutate(notice.undoId!)}
                style={styles.noticeAction}
              >
                <Text style={styles.noticeActionText}>Undo</Text>
              </TouchableOpacity>
            ) : null}
          </Animated.View>
        ) : null}
      </Animated.View>
    </Screen>
  );
}

function FriendsBoard({
  todayOnly = false,
  feed,
  loading,
  onRefresh,
  onPress,
  onPoke,
  pokingTodoId,
}: {
  todayOnly?: boolean;
  feed: FriendFeedItem[];
  loading: boolean;
  onRefresh: () => void;
  onPress: (todo: Todo) => void;
  onPoke: (todoId: string, ownerName: string | null | undefined, title: string) => void;
  pokingTodoId: string | null;
}) {
  return (
    <FlatList
      data={feed}
      keyExtractor={(item) => item.user.id}
      contentContainerStyle={styles.list}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={colors.accent} />
      }
      renderItem={({ item }) => (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Avatar username={item.user.username ?? '?'} size={26} />
            <Text style={[styles.sectionTitle, { flex: 1 }]}>{item.user.username ?? 'Unnamed friend'}</Text>
            <Text style={styles.sectionCount}>{item.todos.length}</Text>
          </View>
          {sortByAnchorDate(item.todos).map((todo) => (
            <TodoCard
              key={todo.id}
              todo={todo}
              readOnly
              showPriority
              onPress={onPress}
              actionTitle="Poke"
              actionLoading={pokingTodoId === todo.id}
              onActionPress={() => onPoke(todo.id, item.user.username, todo.title)}
            />
          ))}
        </View>
      )}
      ListEmptyComponent={
        !loading ? (
          <EmptyState
            icon={<UsersIcon size={32} color={colors.accentLight} strokeWidth={1.8} />}
            title={todayOnly ? 'No tasks for today' : 'Nothing shared yet'}
            description={todayOnly
              ? 'No friends have tasks planned, due or late.'
              : 'When your friends have public active tasks, they will show up here.'}
          />
        ) : null
      }
    />
  );
}

function CalendarBoard({
  empty,
  sections,
  loading,
  onRefresh,
  onComplete,
  onCompleteStep,
  onPress,
  readOnly,
  onPoke,
  pokingTodoId,
  sessionSections,
}: {
  empty?: React.ReactElement;
  sections: CalendarSection[];
  loading: boolean;
  onRefresh: () => void;
  onComplete?: (id: string) => void;
  onCompleteStep?: (todo: Todo, index: number) => void;
  onPress?: (todo: Todo) => void;
  readOnly?: boolean;
  onPoke?: (item: TaskItem) => void;
  pokingTodoId?: string | null;
  sessionSections?: Array<{ key: string; title: string; subtitle: string; data: BodyDoubleSession[] }>;
}) {
  const user = useAuthStore((state) => state.user);

  // Merge task sections with session sections, interleaved by key
  const allSections = useMemo(() => {
    const result: Array<{ key: string; title: string; subtitle: string; tasks: TaskItem[]; sessions: BodyDoubleSession[] }> = [];
    const byKey = new Map<string, (typeof result)[0]>();

    // Add task sections
    for (const sec of sections) {
      const entry = { key: sec.key, title: sec.title, subtitle: sec.subtitle, tasks: sec.data, sessions: [] as BodyDoubleSession[] };
      byKey.set(sec.key, entry);
      result.push(entry);
    }

    // Merge session sections — strip 'bd-' prefix to match task section keys
    if (sessionSections) {
      for (const ss of sessionSections) {
        const dateKey = ss.key.replace(/^bd-/, '');
        const existing = byKey.get(dateKey);
        if (existing) {
          existing.sessions = ss.data;
        } else {
          const entry = { key: ss.key, title: ss.title, subtitle: ss.subtitle, tasks: [], sessions: ss.data };
          byKey.set(dateKey, entry);
          if (dateKey === 'overdue') result.unshift(entry);
          else result.push(entry);
        }
      }
    }

    return result;
  }, [sections, sessionSections]);

  const hasContent = allSections.length > 0;

  return (
    <FlatList
      data={allSections}
      keyExtractor={(section) => section.key}
      contentContainerStyle={styles.list}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={colors.accent} />
      }
      renderItem={({ item: section }) => (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, section.key === 'overdue' && { color: colors.error }]}>{section.title}</Text>
            <Text style={styles.sectionSubtitle}>{section.subtitle}</Text>
            <Animated.Text key={section.tasks.length + section.sessions.length} entering={countEnter} style={styles.sectionCount}>{section.tasks.length + section.sessions.length}</Animated.Text>
          </View>
          {section.tasks.map((item) => (
            <Animated.View layout={completionLayout} exiting={completionExit} key={`${item.owner?.id ?? 'mine'}-${item.todo.id}`}>
              {item.owner ? <Text style={styles.ownerBadge}>{item.owner.username ?? 'Friend'}</Text> : null}
              <TodoCard
                todo={item.todo}
                readOnly={readOnly}
                showPriority
                onComplete={readOnly ? undefined : onComplete}
                onCompleteStep={onCompleteStep}
                onPress={onPress}
                actionTitle={item.owner && onPoke ? 'Poke' : undefined}
                actionLoading={pokingTodoId === item.todo.id}
                onActionPress={item.owner && onPoke ? () => onPoke(item) : undefined}
              />
            </Animated.View>
          ))}
          {section.sessions.map((session) => {
            const acceptedCount = session.invitations?.filter((inv) => inv.status === 'accepted').length ?? 0;
            const totalCount = session.invitations?.length ?? 0;
            const invitees = session.invitations?.flatMap((inv) => inv.invitee?.username ?? []).join(', ');
            return (
              <SessionCard
                key={session.id}
                companions={(session.requester_id === user?.id ? invitees : session.requester?.username) || 'a friend'}
                taskTitle={session.todo?.title}
                scheduledAt={formatDateTimeInTimeZone(session.scheduled_at, user?.timezone, {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
                inviteeCount={totalCount}
                acceptedCount={acceptedCount}
              />
            );
          })}
        </View>
      )}
      ListEmptyComponent={
        !loading && !hasContent ? (
          <Animated.View entering={completionEnter}>{empty ?? <EmptyState
            icon={<CalendarDays size={32} color={colors.accentLight} strokeWidth={1.8} />}
            title="Calendar is empty"
            description="Tasks with do dates or deadlines will line up here by day."
          />}</Animated.View>
        ) : null
      }
    />
  );
}

function DoneBoard({
  empty,
  items,
  loading,
  onRefresh,
  onReopen,
  onPress,
  readOnly,
}: {
  empty?: React.ReactElement;
  items: TaskItem[];
  loading: boolean;
  onRefresh: () => void;
  onReopen?: (id: string) => void;
  onPress?: (todo: Todo) => void;
  readOnly?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      <FlatList
        data={items}
        keyExtractor={(item) => `${item.owner?.id ?? 'mine'}-${item.todo.id}`}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={colors.accent} />
        }
        renderItem={({ item }) => (
          <Animated.View
            entering={reduced ? gentleEnter : rowEnter}
            exiting={reduced ? gentleExit : completionExit}
            layout={reduced ? gentleLayout : listLayout}
          >
            <FinishedRow
              todo={item.todo}
              ownerLabel={item.owner?.username ?? undefined}
              onReopen={readOnly || !onReopen ? undefined : () => onReopen(item.todo.id)}
              onPress={!onPress ? undefined : () => onPress(item.todo)}
            />
          </Animated.View>
        )}
        ListEmptyComponent={
          !loading ? (empty ?? <EmptyState
              icon={<CheckCircle2 size={32} color={colors.accentLight} strokeWidth={1.8} />}
              title="No done tasks yet"
              description={readOnly ? 'Completed public tasks from friends will collect here.' : 'Done tasks stay here so you can revisit or reopen them.'}
            />
          ) : null
        }
      />
    </LayoutAnimationConfig>
  );
}

function FilterBar({
  urgencyFilter,
  onUrgencyFilter,
  tags,
  selectedTagIds,
  onToggleTag,
  onClear,
}: {
  urgencyFilter: UrgencyFilter;
  onUrgencyFilter: (value: UrgencyFilter) => void;
  tags: Tag[];
  selectedTagIds: string[];
  onToggleTag: (tagId: string) => void;
  onClear?: () => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
      {onClear ? <Chip label="Clear" accessibilityLabel="Clear filters" onPress={onClear} /> : null}
      {PRIORITY_ORDER.map((option) => (
        <Chip
          key={option}
          accessibilityRole="checkbox"
          accessibilityLabel={PRIORITIES[option].label}
          label={PRIORITIES[option].short}
          color={PRIORITIES[option].color}
          selected={urgencyFilter === option}
          onPress={() => onUrgencyFilter(urgencyFilter === option ? 'all' : option)}
        />
      ))}
      {tags.map((tag) => (
        <Chip
          key={tag.id}
          accessibilityRole="checkbox"
          accessibilityLabel={`Tag ${tag.name}`}
          label={tag.name}
          color={tag.color}
          selected={selectedTagIds.includes(tag.id)}
          onPress={() => onToggleTag(tag.id)}
        />
      ))}
    </ScrollView>
  );
}

function EmptyState({
  action,
  icon,
  title,
  description,
}: {
  action?: React.ReactNode;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <View style={styles.emptyState}>
      {icon}
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyDescription}>{description}</Text>
      {action ? <View style={{ marginTop: 16 }}>{action}</View> : null}
    </View>
  );
}

function filterTodos(todos: Todo[], urgency: UrgencyFilter, selectedTagIDs: string[]): Todo[] {
  return todos.filter((todo) => {
    const urgencyMatches = urgency === 'all' || todo.priority === urgency;
    if (!urgencyMatches) {
      return false;
    }

    if (selectedTagIDs.length === 0) {
      return true;
    }

    return todo.tags.some((tag) => selectedTagIDs.includes(tag.id));
  });
}

function flattenFeed(feed: FriendFeedItem[]): TaskItem[] {
  return feed.flatMap((entry) => entry.todos.map((todo) => ({ todo, owner: entry.user })));
}

function sortByAnchorDate(todos: Todo[]): Todo[] {
  return [...todos].sort((left, right) => getAnchorTime(left) - getAnchorTime(right));
}

function buildCalendarSections(items: TaskItem[], todayKey: string, timezone?: string): CalendarSection[] {
  const groups = new Map<string, { data: TaskItem[]; sortTime: number; title: string; subtitle: string }>();

  for (const item of items) {
    const { key, ...group } = getCalendarGroup(
      getAnchorIso(item.todo),
      todayKey,
      timezone,
      'Whenever suits'
    );

    if (!groups.has(key)) {
      groups.set(key, { data: [], ...group });
    }

    groups.get(key)?.data.push(item);
  }

  return [...groups.entries()]
    .sort((left, right) => left[1].sortTime - right[1].sortTime)
    .map(([key, value]) => ({
      key,
      title: value.title,
      subtitle: value.subtitle,
      data: value.data.sort((left, right) => getAnchorTime(left.todo) - getAnchorTime(right.todo)),
    }));
}

// Past days collapse into one leading "Overdue" section; the key is shared so
// task and session sections merge in CalendarBoard.
function getCalendarGroup(anchor: string | null | undefined, todayKey: string, timezone: string | undefined, undatedSubtitle: string) {
  if (!anchor) {
    return { key: 'undated', sortTime: Number.MAX_SAFE_INTEGER, title: 'No date', subtitle: undatedSubtitle };
  }

  const key = getDayKey(anchor, timezone);
  if (key < todayKey) {
    return { key: 'overdue', sortTime: Number.MIN_SAFE_INTEGER, title: 'Overdue', subtitle: 'From before today' };
  }

  return {
    key,
    sortTime: new Date(anchor).getTime(),
    title: getDayTitle(anchor, timezone),
    subtitle: getDaySubtitle(anchor, timezone),
  };
}

function getAnchorIso(todo: Todo): string | null {
  const candidates = [todo.planned_at, todo.deadline].filter((value): value is string => !!value);
  if (candidates.length === 0) return null;
  return candidates.sort((left, right) => new Date(left).getTime() - new Date(right).getTime())[0];
}

function getAnchorTime(todo: Todo): number {
  const anchor = getAnchorIso(todo);
  return anchor ? new Date(anchor).getTime() : Number.MAX_SAFE_INTEGER;
}

function getCompletionTime(todo: Todo): number {
  return todo.completed_at ? new Date(todo.completed_at).getTime() : 0;
}

function getDayKey(iso: string, timezone?: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function getDayTitle(iso: string, timezone?: string): string {
  const todayKey = getDayKey(new Date().toISOString(), timezone);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = getDayKey(tomorrow.toISOString(), timezone);
  const targetKey = getDayKey(iso, timezone);

  if (targetKey === todayKey) return 'Today';
  if (targetKey === tomorrowKey) return 'Tomorrow';

  return new Intl.DateTimeFormat(undefined, {
    timeZone: timezone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date(iso));
}

// Later days already carry the date in their title.
function getDaySubtitle(iso: string, timezone?: string): string {
  const title = getDayTitle(iso, timezone);
  if (title !== 'Today' && title !== 'Tomorrow') return '';
  return new Intl.DateTimeFormat(undefined, {
    timeZone: timezone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, gap: 6 },
  headerRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerText: { flex: 1, minWidth: 0 },
  headerTitle: { color: colors.text, fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statusText: { fontSize: 12, fontWeight: '700' },
  ownerSwitch: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 2,
  },
  ownerOption: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 8 },
  ownerOptionActive: { backgroundColor: colors.surfaceAlt },
  ownerLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '800' },
  viewRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border },
  viewTab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  viewTabActive: { borderBottomColor: colors.accent },
  viewLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '800' },
  filterToggle: { width: 48, minHeight: 44, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  filterCount: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  filterRow: { alignItems: 'center', gap: 6, paddingVertical: 4 },
  list: { paddingHorizontal: 16, paddingBottom: 72 },
  section: { marginBottom: 10 },
  sectionHeader: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  sectionSubtitle: { flex: 1, color: colors.textDim, fontSize: 12, fontWeight: '600' },
  sectionCount: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  ownerBadge: { color: colors.accentLight, fontSize: 12, fontWeight: '700', marginBottom: 4, marginLeft: 4 },
  emptyState: { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, gap: 6 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 4 },
  emptyDescription: { color: colors.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  notice: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 10,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    backgroundColor: colors.surfaceAlt,
    zIndex: 3,
    elevation: 6,
  },
  noticeText: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14, fontWeight: '600' },
  noticeAction: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  noticeActionText: { color: colors.accent, fontSize: 14, fontWeight: '800' },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.warning + '18',
    borderWidth: 1,
    borderColor: colors.warning + '33',
  },
  offlineBannerText: { color: colors.warning, fontSize: 13, fontWeight: '700', flex: 1 },
});
