import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { colors } from '../../constants/colors';

interface Props {
  label: string;
  onPress: () => void;
  selected?: boolean;
  color?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'checkbox' | 'radio';
}

// Drawn at 34pt so rows of choices stay compact; the slop keeps a 44pt target.
export function Chip({ label, onPress, selected, color = colors.accentLight, disabled, accessibilityLabel = label, accessibilityRole = 'button' }: Props) {
  return (
    <TouchableOpacity
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityRole === 'button' ? { disabled: !!disabled } : { checked: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 5, bottom: 5 }}
      style={[styles.chip, selected && { borderColor: color, backgroundColor: `${color}2E` }]}
    >
      <Text numberOfLines={1} style={[styles.text, { color: selected ? color : colors.textMuted }]}>{selected ? `✓ ${label}` : label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 34,
    maxWidth: '100%',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 9,
  },
  text: { fontSize: 13, fontWeight: '700' },
});
