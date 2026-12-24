import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Play, Timer } from 'lucide-react-native';
import { colors, tint } from '../../constants/colors';
import { control, font, icon, radius, space } from '../../constants/layout';
import { useRemaining } from '../../hooks/useRemaining';
import { formatCountdown } from '../../services/focus';
import type { Todo } from '../../services/todos.api';
import { useFocusStore } from '../../store/focusStore';

// Offers a single place to begin, or the way back into a session already running.
export function FocusBanner({ suggestion, onOpen }: { suggestion?: Todo; onOpen: (todoId: string) => void }) {
  const session = useFocusStore((s) => s.session);
  const remaining = useRemaining(session?.endsAt);
  const target = session ? { id: session.todoId, title: session.title } : suggestion;
  if (!target) return null;
  const lead = !session ? 'Start with' : remaining > 0 ? formatCountdown(remaining) : "Time's up";
  const Icon = session ? Timer : Play;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={session ? `Return to focus: ${target.title}` : `Start with ${target.title}`}
      onPress={() => onOpen(target.id)}
      style={[styles.banner, session && styles.running]}
      activeOpacity={0.85}
    >
      <Icon size={icon.sm} color={colors.accent} strokeWidth={2.2} />
      <Text style={styles.lead}>{lead}</Text>
      <Text style={styles.title} numberOfLines={1}>{target.title}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: control.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    marginBottom: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    ...tint(colors.accent),
  },
  running: { borderColor: colors.accent },
  lead: { color: colors.accent, fontSize: font.body, fontWeight: '800', fontVariant: ['tabular-nums'] },
  title: { flex: 1, minWidth: 0, color: colors.text, fontSize: font.body, fontWeight: '600' },
});
