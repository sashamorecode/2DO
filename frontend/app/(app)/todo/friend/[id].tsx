import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
} from 'lucide-react-native';
import { colors, tint } from '../../../../constants/colors';
import { avatar, font, icon, radius, space } from '../../../../constants/layout';
import { CheckBox } from '../../../../components/ui/CheckBox';
import { LoadState } from '../../../../components/ui/LoadState';
import { Screen } from '../../../../components/ui/Screen';
import { Avatar } from '../../../../components/ui/Avatar';
import { PriorityBadge } from '../../../../components/todo/PriorityBadge';
import { TagChip } from '../../../../components/todo/TagChip';
import { DetailPart } from '../../../../components/ui/ContainerTransform';
import { feedApi, FriendFeedItem } from '../../../../services/feed.api';
import {
  formatDateTimeInTimeZone,
  formatTodoDateInTimeZone,
} from '../../../../services/timezone';
import { useAuthStore } from '../../../../store/authStore';

export default function FriendTodoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const timezone = useAuthStore((s) => s.user?.timezone);

  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['friend-todo', id],
    queryFn: () => feedApi.getTodo(id!),
    enabled: !!id,
    // The row already has the public fields. Keep checking access on the server.
    placeholderData: () => {
      for (const status of ['pending', 'completed']) {
        for (const { user, todos } of qc.getQueryData<FriendFeedItem[]>(['feed', status]) ?? []) {
          const todo = todos.find((item) => item.id === id);
          if (todo) return { todo, owner: user };
        }
      }
    },
  });

  if (isLoading) {
    return (
      <Screen style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  if (isError || !data) {
    const offline = isAxiosError(error) && !error.response;
    return (
      <Screen style={styles.content}>
        <LoadState
          loading={isRefetching}
          title={offline ? "Couldn't load task" : 'Task unavailable'}
          description={offline ? 'Check your connection and try again.' : 'It may have been made private or removed.'}
          onRetry={isRefetching ? undefined : () => { void refetch(); }}
        />
      </Screen>
    );
  }

  const { todo, owner } = data;
  const ownerName = owner.username ?? 'Friend';
  const steps = todo.steps ?? [];

  const dueText = todo.deadline
    ? formatTodoDateInTimeZone(todo.deadline, timezone, 'end')
    : null;
  const doText = todo.planned_at
    ? formatTodoDateInTimeZone(todo.planned_at, timezone, 'morning')
    : null;
  const completedText = todo.completed_at
    ? formatDateTimeInTimeZone(todo.completed_at, timezone, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <DetailPart order="title">
          <View style={styles.ownerRow}>
            <Avatar username={ownerName} size={avatar.md} />
            <View style={styles.ownerTextBlock}>
              <Text style={styles.ownerLabel}>Shared by</Text>
              <Text style={styles.ownerName}>{ownerName}</Text>
            </View>
            <View style={styles.readOnlyBadge}>
              <Eye size={icon.xs} color={colors.accentLight} strokeWidth={2.5} />
              <Text style={styles.readOnlyText}>Read-only</Text>
            </View>
          </View>
        </DetailPart>

        <DetailPart order="title">
          <View style={styles.card}>
            <Text style={styles.title}>{todo.title}</Text>

            <View style={styles.badgeRow}>
              <PriorityBadge priority={todo.priority} />
              {todo.status === 'completed' ? (
                <View style={styles.doneBadge}>
                  <CheckCircle2 size={icon.xs} color={colors.success} strokeWidth={2.5} />
                  <Text style={styles.doneText}>Completed</Text>
                </View>
              ) : null}
            </View>

            {todo.description ? (
              <Text style={styles.description}>{todo.description}</Text>
            ) : (
              <Text style={styles.placeholder}>No description provided.</Text>
            )}

            {todo.tags.length > 0 ? (
              <View style={styles.tagsRow}>
                {todo.tags.map((tag) => (
                  <TagChip key={tag.id} tag={tag} />
                ))}
              </View>
            ) : null}
          </View>
        </DetailPart>

        <DetailPart order="second">
          <View style={styles.card}>
            <InfoRow
              icon={<Clock size={icon.sm} color={colors.textMuted} strokeWidth={2.2} />}
              label="Due date"
              value={dueText}
              fallback="No due date"
            />
            <InfoRow
              icon={<CalendarDays size={icon.sm} color={colors.textMuted} strokeWidth={2.2} />}
              label="Do date"
              value={doText}
              fallback="No do date"
            />
            {steps.length > 0 ? (
              <View style={styles.stepsSection}>
                <Text style={styles.infoLabel}>Steps</Text>
                {steps.map((step) => (
                  <View key={step.id} style={styles.stepRow}>
                    <CheckBox checked={step.completed} />
                    <Text style={[styles.stepName, step.completed && styles.stepNameCompleted]}>
                      {step.name}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {completedText ? (
              <InfoRow
                icon={<CheckCircle2 size={icon.sm} color={colors.success} strokeWidth={2.2} />}
                label="Completed"
                value={completedText}
              />
            ) : null}
          </View>
        </DetailPart>
      </ScrollView>
    </Screen>
  );
}

function InfoRow({
  icon,
  label,
  value,
  fallback,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null;
  fallback?: string;
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>{icon}</View>
      <View style={styles.infoTextBlock}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={value ? styles.infoValue : styles.infoValueMuted}>
          {value ?? fallback ?? '—'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.xxl, gap: space.md },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ownerTextBlock: { flex: 1 },
  ownerLabel: {
    color: colors.textDim,
    fontSize: font.badge,
    fontWeight: '700',
  },
  ownerName: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  readOnlyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs,
    borderRadius: radius.pill,
    borderWidth: 1,
    ...tint(colors.accent),
  },
  readOnlyText: {
    color: colors.accentLight,
    fontSize: font.badge,
    fontWeight: '700',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.md,
  },
  title: {
    color: colors.text,
    fontSize: font.display,
    fontWeight: '800',
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs,
    borderRadius: radius.pill,
    borderWidth: 1,
    ...tint(colors.success),
  },
  doneText: { color: colors.success, fontWeight: '700', fontSize: font.badge },
  description: {
    color: colors.text,
    fontSize: font.title,
    lineHeight: 22,
  },
  placeholder: {
    color: colors.textDim,
    fontSize: font.body,
  },
  tagsRow: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  infoIcon: {
    width: avatar.md,
    height: avatar.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTextBlock: { flex: 1 },
  infoLabel: {
    color: colors.textDim,
    fontSize: font.badge,
    fontWeight: '700',
  },
  infoValue: { color: colors.text, fontSize: font.title, fontWeight: '600' },
  infoValueMuted: { color: colors.textMuted, fontSize: font.title },
  stepsSection: { gap: space.sm },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepName: { flex: 1, color: colors.text, fontSize: font.title },
  stepNameCompleted: { textDecorationLine: 'line-through', color: colors.textDim },
});
