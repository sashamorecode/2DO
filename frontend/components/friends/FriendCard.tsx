import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { colors } from '../../constants/colors';
import { avatar, control, font, radius, space } from '../../constants/layout';
import { Avatar } from '../ui/Avatar';

interface Props {
  username: string;
  onRemove?: () => void;
  disabled?: boolean;
  loading?: boolean;
}

export function FriendCard({ username, onRemove, disabled, loading }: Props) {
  return (
    <View style={styles.card}>
      <Avatar username={username} size={avatar.md} />
      <Text style={styles.name}>{username}</Text>
      {onRemove && (
        <TouchableOpacity disabled={disabled || loading} accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }} accessibilityRole="button" accessibilityLabel={`Remove ${username} from friends`} onPress={onRemove} style={styles.removeBtn}>
          {loading ? <ActivityIndicator color={colors.error} /> : <Text style={styles.removeText}>Remove</Text>}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
    gap: space.md,
  },
  name: { flex: 1, color: colors.text, fontSize: font.title, fontWeight: '600' },
  removeBtn: { minHeight: control.sm, justifyContent: 'center', paddingLeft: space.md },
  removeText: { color: colors.error, fontSize: font.body, fontWeight: '700' },
});
