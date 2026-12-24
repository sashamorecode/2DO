import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, tint } from '../../constants/colors';
import { avatar, radius } from '../../constants/layout';

interface Props {
  username: string;
  size?: number;
}

export function getInitials(username: string): string {
  return username.slice(0, 2).toUpperCase();
}

export function Avatar({ username, size = avatar.md}: Props) {
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: radius.pill },
      ]}
    >
      <Text style={[styles.text, { fontSize: Math.round(size * 0.35) }]}>
        {getInitials(username)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    borderWidth: 1,
    ...tint(colors.accent),
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { color: colors.accent, fontWeight: '700' },
});
