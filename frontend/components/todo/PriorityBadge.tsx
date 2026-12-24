import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Flame, Star, Leaf } from 'lucide-react-native';
import { tint } from '../../constants/colors';
import { font, icon, radius, space } from '../../constants/layout';
import { Priority, PRIORITIES } from '../../constants/priorities';

const ICONS: Record<Priority, typeof Flame> = {
  A: Flame,
  B: Star,
  C: Leaf,
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  const { label, color } = PRIORITIES[priority];
  const Icon = ICONS[priority];
  return (
    <View style={[styles.badge, tint(color)]}>
      <Icon size={icon.xs} color={color} strokeWidth={2.5} />
      <Text style={[styles.label, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  label: { flexShrink: 1, minWidth: 0, fontWeight: '700', fontSize: font.badge },
});
