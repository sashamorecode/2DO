import { AppDialog } from '../../../services/appDialog';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { colors, tint } from '../../../constants/colors';
import { font, radius, space } from '../../../constants/layout';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import { LoadState } from '../../../components/ui/LoadState';
import { Screen } from '../../../components/ui/Screen';
import { DateTimeField } from '../../../components/ui/DateTimeField';
import { KeyboardAwareScrollView } from '../../../components/ui/KeyboardAwareScrollView';
import { friendsApi } from '../../../services/friends.api';
import { todosApi, Todo } from '../../../services/todos.api';
import { bodyDoubleApi } from '../../../services/bodyDouble.api';
import { serializeTodoDateInTimeZone, parseTodoDateInTimeZone, hasMeaningfulTodoTime } from '../../../services/timezone';
import { useAuthStore } from '../../../store/authStore';

const schema = z.object({
  friendIds: z.array(z.string()).min(1, 'Select at least one friend'),
  message: z.string().optional(),
  scheduledAt: z.date(),
  scheduledHasTime: z.boolean(),
});

type FormData = z.input<typeof schema>;

export default function BodyDoubleRequestScreen() {
  const { todoId } = useLocalSearchParams<{ todoId: string }>();
  const { data: todo, isLoading } = useQuery({
    queryKey: ['todo', todoId],
    queryFn: () => todosApi.get(todoId!),
    enabled: !!todoId,
  });

  if (!todoId) {
    return (
      <Screen style={styles.screen}>
        <Text style={styles.emptyText}>No task specified.</Text>
      </Screen>
    );
  }
  if (isLoading) return <Screen style={styles.screen}><LoadState loading title="Loading task…" /></Screen>;
  // This screen stays mounted between visits. The key gives each task its own
  // friends, date and message instead of the previous task's.
  return <RequestForm key={todoId} todoId={todoId} todo={todo} />;
}

function RequestForm({ todoId, todo }: { todoId: string; todo?: Todo }) {
  const router = useRouter();
  const qc = useQueryClient();
  const timezone = useAuthStore((s) => s.user?.timezone);

  const { data: friends = [], isLoading: friendsLoading } = useQuery({
    queryKey: ['friends'],
    queryFn: friendsApi.list,
  });

  const createMutation = useMutation({
    mutationFn: async (data: FormData) => {
      return bodyDoubleApi.createSession({
        todo_id: todoId,
        invitee_ids: data.friendIds,
        message: data.message?.trim() || undefined,
        scheduled_at: serializeTodoDateInTimeZone(
          data.scheduledAt,
          data.scheduledHasTime,
          'morning',
          timezone
        )!,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['body-double-sessions'] });
      qc.invalidateQueries({ queryKey: ['todos'] });
      qc.invalidateQueries({ queryKey: ['todo', todoId] });
      router.back();
    },
    onError: (error: any) => {
      AppDialog.alert('Error', error?.response?.data?.error ?? 'Failed to send invitations.');
    },
  });

  const defaultPlannedAt = todo?.planned_at
    ? parseTodoDateInTimeZone(todo.planned_at, timezone)
    : null;

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      friendIds: [],
      message: '',
      scheduledAt: defaultPlannedAt ?? new Date(),
      scheduledHasTime: defaultPlannedAt
        ? hasMeaningfulTodoTime(todo?.planned_at ?? null, 'morning', timezone)
        : false,
    },
  });

  const { friendIds: selectedFriendIds, scheduledAt, scheduledHasTime } = watch();

  function toggleFriend(id: string) {
    setValue(
      'friendIds',
      selectedFriendIds.includes(id)
        ? selectedFriendIds.filter((fid) => fid !== id)
        : [...selectedFriendIds, id],
      { shouldDirty: true }
    );
  }

  const dateDiffers =
    todo?.planned_at &&
    scheduledAt &&
    parseTodoDateInTimeZone(todo.planned_at, timezone)?.toDateString() !==
      scheduledAt.toDateString();

  return (
    <Screen style={styles.screen}>
      <KeyboardAwareScrollView style={styles.container}>
        {todo && (
          <View style={styles.taskRef}>
            <Text style={styles.taskRefLabel}>Task</Text>
            <Text style={styles.taskRefTitle}>{todo.title}</Text>
          </View>
        )}

        <Text style={styles.label}>Who</Text>
        {friendsLoading ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : friends.length === 0 ? (
          <Text style={styles.emptyText}>
            No friends yet. Add friends from the Social tab first.
          </Text>
        ) : (
          <View style={styles.friendsList}>
            {friends.map((f) => {
              return (
                <Chip
                  key={f.user.id}
                  accessibilityRole="checkbox"
                  label={f.user.username}
                  selected={selectedFriendIds.includes(f.user.id)}
                  onPress={() => toggleFriend(f.user.id)}
                />
              );
            })}
          </View>
        )}
        {errors.friendIds && (
          <Text style={styles.errorText}>{errors.friendIds.message}</Text>
        )}

        <DateTimeField
          label="When"
          date={scheduledAt}
          hasTime={scheduledHasTime}
          onDate={(d) => setValue('scheduledAt', d)}
          onHasTime={(b) => setValue('scheduledHasTime', b)}
        />

        {dateDiffers && (
          <View style={styles.dateNote}>
            <Text style={styles.dateNoteText}>
              The task's do date will be updated to match this session date.
            </Text>
          </View>
        )}

        <Controller
          control={control}
          name="message"
          render={({ field: { onChange, value } }) => (
            <Input
              label="Message"
              value={value ?? ''}
              onChangeText={onChange}
              placeholder="Hey, let's work together! 🎯"
              multiline
              numberOfLines={3}
              style={{ minHeight: 80, textAlignVertical: 'top' }}
            />
          )}
        />

        <Button
          title="Send Invitations"
          onPress={handleSubmit((data) => createMutation.mutate(data))}
          loading={createMutation.isPending}
          style={styles.submitBtn}
        />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: space.lg, paddingTop: space.xs },
  container: { flex: 1 },
  taskRef: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: space.md,
    marginBottom: space.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  taskRefLabel: { color: colors.textMuted, fontSize: font.caption, fontWeight: '600', marginBottom: space.xs },
  taskRefTitle: { color: colors.text, fontSize: font.title, fontWeight: '700' },
  label: { color: colors.textMuted, fontSize: font.label, fontWeight: '600', marginBottom: space.sm },
  friendsList: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  errorText: { color: colors.error, fontSize: font.caption, marginBottom: space.sm },
  emptyText: { color: colors.textDim, fontSize: font.label, marginBottom: space.lg },
  dateNote: {
    borderRadius: radius.md,
    borderWidth: 1,
    ...tint(colors.warning),
    padding: space.md,
    marginBottom: space.md,
  },
  dateNoteText: { color: colors.warning, fontSize: font.caption, fontWeight: '600' },
  submitBtn: { marginTop: space.sm, marginBottom: space.xxl },
});
