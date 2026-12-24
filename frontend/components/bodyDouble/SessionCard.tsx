import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Users } from 'lucide-react-native';
import { colors } from '../../constants/colors';

interface Props {
  companions: string;
  taskTitle?: string;
  scheduledAt: string;
  inviteeCount: number;
  acceptedCount: number;
}

export function SessionCard({
  companions,
  taskTitle,
  scheduledAt,
  inviteeCount,
  acceptedCount,
}: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.iconContainer}>
        <Users size={16} color={colors.accentLight} strokeWidth={2.2} />
      </View>
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={1}>
          {taskTitle ?? 'Body Double Session'}
        </Text>
        <Text style={styles.subtitle}>
          {scheduledAt} with {companions}{inviteeCount > 1 ? ` · ${acceptedCount}/${inviteeCount} joined` : acceptedCount ? ' · joined' : ''}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.accent + '44',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconContainer: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.accent + '22',
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 12 },
});
