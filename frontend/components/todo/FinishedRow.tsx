import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { CheckCircle2, RotateCcw, Lock } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { control, font, icon, radius, space } from '../../constants/layout';
import { Todo } from '../../services/todos.api';
import { TagChip } from './TagChip';
import { formatDateTimeInTimeZone } from '../../services/timezone';
import { useAuthStore } from '../../store/authStore';

interface Props {
  todo: Todo;
  onReopen?: () => void;
  onPress?: () => void;
  ownerLabel?: string;
}

export function FinishedRow({ todo, onReopen, onPress, ownerLabel }: Props) {
  const timezone = useAuthStore((s) => s.user?.timezone);
  const finishedAt = todo.completed_at
    ? formatDateTimeInTimeZone(todo.completed_at, timezone, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;
  return (
    <View style={styles.card}>
      <TouchableOpacity accessibilityRole={onPress ? "button" : undefined} accessibilityHint="Opens task details" style={styles.left} onPress={onPress} activeOpacity={0.85} disabled={!onPress}>
        <CheckCircle2 size={icon.md} color={colors.success} strokeWidth={2.2} />
        <View style={styles.content}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={2}>
              {todo.title}
            </Text>
            {todo.is_private && <Lock size={icon.xs} color={colors.textDim} strokeWidth={2.5} />}
          </View>
          <View style={styles.meta}>
            {ownerLabel ? <Text style={styles.ownerLabel}>{ownerLabel}</Text> : null}
            {finishedAt && (
              <Text style={styles.finishedAt}>
                Finished {finishedAt}
              </Text>
            )}
            {todo.tags.map((tag) => (
              <TagChip key={tag.id} tag={tag} />
            ))}
          </View>
        </View>
      </TouchableOpacity>
      {onReopen ? (
        <TouchableOpacity
          onPress={onReopen}
          accessibilityRole="button"
          style={styles.reopenBtn}
          accessibilityLabel={`Reactivate task: ${todo.title}`}
        >
          <RotateCcw size={icon.sm} color={colors.accentLight} strokeWidth={2.2} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    marginBottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  left: { flexDirection: 'row', alignItems: 'center', flex: 1, minHeight: control.md, gap: space.md, paddingVertical: space.sm, paddingLeft: space.md, paddingRight: space.sm },
  content: { flex: 1, gap: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: {
    color: colors.textMuted,
    fontSize: font.title,
    fontWeight: '600',
    flexShrink: 1,
    textDecorationLine: 'line-through',
    textDecorationColor: colors.textDim,
  },
  meta: { flexDirection: 'row', gap: space.sm, alignItems: 'center', flexWrap: 'wrap' },
  ownerLabel: {
    color: colors.accentLight,
    fontSize: font.caption,
    fontWeight: '700',
  },
  finishedAt: { color: colors.textDim, fontSize: font.caption, fontWeight: '600' },
  reopenBtn: { width: 48, minHeight: control.md, alignItems: 'center', justifyContent: 'center' },
});
