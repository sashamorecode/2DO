import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Play, Timer } from 'lucide-react-native';
import { colors } from '../../constants/colors';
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
      <Icon size={16} color={colors.accent} strokeWidth={2.6} />
      <Text style={styles.lead}>{lead}</Text>
      <Text style={styles.title} numberOfLines={1}>{target.title}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    marginBottom: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: `${colors.accent}55`,
    backgroundColor: `${colors.accent}1A`,
  },
  running: { borderColor: colors.accent },
  lead: { color: colors.accent, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  title: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14, fontWeight: '600' },
});
