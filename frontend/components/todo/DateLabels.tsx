import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { AlertTriangle, CalendarCheck, Clock } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import type { Todo } from '../../services/todos.api';
import { describeTodoDates } from '../../services/todoDates';
import { useAuthStore } from '../../store/authStore';

const TONES = { late: colors.error, today: colors.warning, upcoming: colors.textMuted };

export function DateLabels({ todo }: { todo: Todo }) {
  const timezone = useAuthStore((s) => s.user?.timezone);
  return describeTodoDates(todo, timezone).map(({ kind, text, tone }) => {
    const Icon = tone === 'late' ? AlertTriangle : kind === 'do' ? CalendarCheck : Clock;
    return (
      <View key={kind} style={styles.label}>
        <Icon size={12} color={TONES[tone]} strokeWidth={2.6} />
        <Text style={[styles.text, { color: TONES[tone] }]}>{text}</Text>
      </View>
    );
  });
}

const styles = StyleSheet.create({
  label: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  text: { fontSize: 12, fontWeight: '700' },
});
