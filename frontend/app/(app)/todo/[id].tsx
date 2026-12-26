import { AppDialog } from '../../../services/appDialog';
import React, { useLayoutEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Timer, Trash2, Users } from 'lucide-react-native';
import { colors } from '../../../constants/colors';
import { font, icon, space } from '../../../constants/layout';
import { leaveDetail } from '../../../components/ui/ContainerTransform';
import { LoadState } from '../../../components/ui/LoadState';
import { OfflineBanner } from '../../../components/ui/OfflineBanner';
import { Screen } from '../../../components/ui/Screen';
import { TodoForm } from '../../../components/todo/TodoForm';
import { todosApi, CreateTodoInput, Todo } from '../../../services/todos.api';
import { hasMeaningfulTodoTime, parseTodoDateInTimeZone } from '../../../services/timezone';
import { useAuthStore } from '../../../store/authStore';
import { useOfflineTodoOps } from '../../../services/todos.api.offline';
import { useOfflineStore } from '../../../store/offlineStore';
import { useFocusStore } from '../../../store/focusStore';

export default function EditTodoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const qc = useQueryClient();
  const timezone = useAuthStore((s) => s.user?.timezone);
  const userId = useAuthStore((s) => s.user?.id) ?? '';
  const isOnline = useOfflineStore((s) => s.isOnline);
  const refreshPending = useOfflineStore((s) => s.refreshPending);
  const { updateTodo, deleteTodo } = useOfflineTodoOps(qc, userId);
  // Set before deleting so the form does not try to re-save the task.
  const suspendAutoSaveRef = useRef(false);

  const { data: todo, isLoading, refetch } = useQuery({
    queryKey: ['todo', id],
    queryFn: () => todosApi.get(id!),
    enabled: !!id,
    initialData: () => [...(qc.getQueryData<Todo[]>(['todos', 'pending']) ?? []), ...(qc.getQueryData<Todo[]>(['todos', 'completed']) ?? [])].find((item) => item.id === id),
    // Cached list data is usable offline, but refresh detail when connected.
    initialDataUpdatedAt: 0,
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteTodo(id!),
    onSuccess: () => {
      useFocusStore.getState().stopFor(id!);
      qc.invalidateQueries({ queryKey: ['todos'] });
      refreshPending();
      void leaveDetail(() => router.replace('/(app)'));
    },
    onError: (error: any) => {
      suspendAutoSaveRef.current = false;
      AppDialog.alert('Could not delete task', error?.response?.data?.error ?? 'Please try again.');
    },
  });

  async function save(data: CreateTodoInput) {
    await updateTodo(id!, data);
    qc.invalidateQueries({ queryKey: ['todos'] });
    qc.invalidateQueries({ queryKey: ['todo', id] });
    refreshPending();
  }

  async function handleSubmit(data: CreateTodoInput) {
    await save(data);
    await leaveDetail(() => router.replace('/(app)'));
  }

  function confirmDelete() {
    AppDialog.alert('Delete Task', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          suspendAutoSaveRef.current = true;
          deleteMutation.mutate();
        },
      },
    ]);
  }

  // Runs on every render, including while loading: this screen stays mounted
  // between tasks, and the header must never act on the previous one.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: todo ? () => (
        <View style={styles.actions}>
          {todo.status === 'pending' ? (
            <>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/(app)/focus', params: { todoId: id } })}
                style={styles.focusAction}
              >
                <Timer size={icon.sm} color={colors.accent} strokeWidth={2.2} />
                <Text style={styles.focusText} maxFontSizeMultiplier={1.3}>Focus</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Request body double"
                onPress={() => router.push(`/(app)/body-double/request?todoId=${id}`)}
                style={styles.iconAction}
              >
                <Users size={icon.md} color={colors.accentLight} strokeWidth={2.2} />
              </TouchableOpacity>
            </>
          ) : null}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete task" onPress={confirmDelete} style={styles.iconAction}>
            <Trash2 size={icon.md} color={colors.error} strokeWidth={2.2} />
          </TouchableOpacity>
        </View>
      ) : undefined,
    });
  });

  if (isLoading) {
    return (
      <Screen style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  if (!todo) {
    return (
      <Screen style={[styles.screen, styles.margins]}>
        <LoadState
          title={isOnline ? "Couldn't load this task" : "This task isn't available offline"}
          description="Your task has not been changed. Try loading it again when connected."
          onRetry={isOnline ? () => { void refetch(); } : undefined}
        />
      </Screen>
    );
  }

  return (
    <Screen style={styles.screen}>
      {!isOnline ? <View style={styles.margins}><OfflineBanner message="Offline. Changes will sync when you reconnect." /></View> : null}
      <TodoForm
        key={id}
        revision={todo.updated_at}
        initialValues={{
          title: todo.title,
          description: todo.description,
          priority: todo.priority,
          tagIds: todo.tags.map((tag) => tag.id),
          deadline: parseTodoDateInTimeZone(todo.deadline, timezone),
          deadlineHasTime: hasMeaningfulTodoTime(todo.deadline, 'end', timezone),
          plannedAt: parseTodoDateInTimeZone(todo.planned_at, timezone),
          plannedHasTime: hasMeaningfulTodoTime(todo.planned_at, 'morning', timezone),
          steps: todo.steps ?? [],
          isPrivate: todo.is_private,
        }}
        onSubmit={handleSubmit}
        onAutoSave={save}
        suspendAutoSaveRef={suspendAutoSaveRef}
        submitLabel="Save Changes"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: space.xs },
  margins: { paddingHorizontal: space.lg },
  centered: { justifyContent: 'center', alignItems: 'center', flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', marginRight: space.sm },
  focusAction: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
  },
  focusText: { color: colors.accent, fontWeight: '700', fontSize: font.body },
  iconAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
