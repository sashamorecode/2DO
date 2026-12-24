import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { colors } from '../../constants/colors';
import { avatar, font, space } from '../../constants/layout';
import { countEnter } from '../completion/CompletionLayout';

export function SectionHeader({ title, subtitle, count, color = colors.text, leading }: {
  title: string;
  subtitle?: string;
  count?: number;
  color?: string;
  leading?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      {leading}
      <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color }]}>{title}</Text>
      <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text>
      {count === undefined ? null : <Animated.Text key={count} entering={countEnter} style={styles.count}>{count}</Animated.Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: avatar.sm, flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  title: { flexShrink: 1, fontSize: font.body, fontWeight: '700' },
  subtitle: { flex: 1, color: colors.textDim, fontSize: font.caption, fontWeight: '600' },
  count: { color: colors.textDim, fontSize: font.caption, fontWeight: '700' },
});
