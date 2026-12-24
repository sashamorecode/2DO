import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { colors, tint } from '../../constants/colors';
import { control, font, radius, space } from '../../constants/layout';

interface Props {
  label: string;
  onPress: () => void;
  selected?: boolean;
  color?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'checkbox' | 'radio';
}

// Drawn at 36pt so rows of choices stay compact; the slop keeps a 44pt target.
export function Chip({ label, onPress, selected, color = colors.accentLight, disabled, accessibilityLabel = label, accessibilityRole = 'button' }: Props) {
  return (
    <TouchableOpacity
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityRole === 'button' ? { disabled: !!disabled } : { checked: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: space.xs, bottom: space.xs }}
      style={[styles.chip, selected && { ...tint(color), borderColor: color }]}
    >
      <Text numberOfLines={1} style={[styles.text, { color: selected ? color : colors.textMuted }]}>{selected ? `✓ ${label}` : label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: control.chip,
    maxWidth: '100%',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
  },
  text: { fontSize: font.label, fontWeight: '700' },
});
