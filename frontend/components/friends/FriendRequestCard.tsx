import { AppDialog } from '../../services/appDialog';
import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, tint } from '../../constants/colors';
import { avatar, font, radius, space } from '../../constants/layout';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';

interface Props {
  username: string;
  onAccept: () => Promise<unknown>;
  onDecline: () => Promise<unknown>;
  disabled?: boolean;
}

export function FriendRequestCard({ username, onAccept, onDecline, disabled }: Props) {
  const pending = useRef(false);
  const [action, setAction] = useState<'accept' | 'decline' | null>(null);
  const unavailable = !!disabled || action !== null;
  async function respond(next: 'accept' | 'decline') {
    if (disabled || pending.current) return;
    pending.current = true;
    setAction(next);
    try {
      await (next === 'accept' ? onAccept() : onDecline());
    } catch {
      AppDialog.alert("Couldn't respond to this request", 'Please try again when connected.');
    } finally {
      pending.current = false;
      setAction(null);
    }
  }
  return (
    <View style={styles.card}>
      <View style={styles.identity}>
        <Avatar username={username} size={avatar.md} />
        <Text style={styles.name}>{username}</Text>
      </View>
      <View style={styles.actions}>
        <Button size="sm" variant="success" title="Accept" accessibilityLabel={`Accept request from ${username}`} disabled={unavailable} loading={action === 'accept'} onPress={() => { void respond('accept'); }} style={styles.button} />
        <Button size="sm" variant="danger" title="Decline" accessibilityLabel={`Decline request from ${username}`} disabled={unavailable} loading={action === 'decline'} onPress={() => { void respond('decline'); }} style={styles.button} />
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
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { flex: 1, color: colors.text, fontSize: font.title, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: space.sm },
  button: { flex: 1 },
});
