import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, tint } from '../../constants/colors';
import { font, radius, space } from '../../constants/layout';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';

interface Props {
  username: string;
  taskTitle?: string;
  message?: string;
  scheduledAt: string;
  disabled?: boolean;
  onAccept: () => void;
  onMaybe: () => void;
  onDecline: () => void;
}

export function BodyDoubleInvitationCard({
  username,
  taskTitle,
  message,
  scheduledAt,
  disabled,
  onAccept,
  onMaybe,
  onDecline,
}: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <Avatar username={username} />
        <View style={styles.info}>
          <Text style={styles.name}>{username}</Text>
          {taskTitle && <Text style={styles.taskTitle}>{taskTitle}</Text>}
          <Text style={styles.date}>{scheduledAt}</Text>
        </View>
      </View>

      {message ? (
        <View style={styles.messageBox}>
          <Text style={styles.messageText}>{message}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Button size="sm" variant="success" title="Accept" onPress={onAccept} disabled={disabled} style={styles.button} />
        <Button size="sm" variant="warning" title="Maybe" onPress={onMaybe} disabled={disabled} style={styles.button} />
        <Button size="sm" variant="danger" title="Can't Come" onPress={onDecline} disabled={disabled} style={styles.button} />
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
    borderColor: tint(colors.accent).borderColor,
    gap: space.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  info: { flex: 1, gap: space.xxs },
  name: { color: colors.text, fontSize: font.title, fontWeight: '600' },
  taskTitle: { color: colors.textMuted, fontSize: font.label },
  date: { color: colors.accentLight, fontSize: font.caption, fontWeight: '600' },
  messageBox: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: space.sm,
    borderLeftWidth: 3,
    borderLeftColor: colors.accentMuted,
  },
  messageText: { color: colors.textMuted, fontSize: font.label, fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: space.sm },
  button: { flex: 1 },
});
