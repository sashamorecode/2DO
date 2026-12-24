import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Users } from 'lucide-react-native';
import { colors, tint } from '../../constants/colors';
import { avatar, font, icon, radius, space } from '../../constants/layout';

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
        <Users size={icon.sm} color={colors.accentLight} strokeWidth={2.2} />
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
    borderRadius: radius.md,
    padding: space.md,
    marginBottom: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  iconContainer: {
    width: avatar.md,
    height: avatar.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    ...tint(colors.accent),
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1, gap: space.xxs },
  title: { color: colors.text, fontSize: font.title, fontWeight: '600' },
  subtitle: { color: colors.textMuted, fontSize: font.caption },
});
