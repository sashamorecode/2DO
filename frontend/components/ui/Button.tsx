import React from 'react';
import { TouchableOpacity, Text, StyleSheet, ActivityIndicator, ViewStyle } from 'react-native';
import { colors, tint } from '../../constants/colors';
import { control, font, radius, space } from '../../constants/layout';

const variants = {
  primary: { backgroundColor: colors.accent, borderColor: colors.accentDark, color: colors.onAccent },
  secondary: { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.accentLight },
  success: { ...tint(colors.success), color: colors.success },
  warning: { ...tint(colors.warning), color: colors.warning },
  danger: { ...tint(colors.error), color: colors.error },
} as const;

interface Props {
  title: string;
  onPress: () => void;
  variant?: keyof typeof variants;
  /** sm is for actions inside a card or sharing a row. */
  size?: 'sm' | 'md';
  accessibilityLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

export function Button({ title, onPress, variant = 'primary', size = 'md', accessibilityLabel = title, loading, disabled, style }: Props) {
  const { color, ...surface } = variants[variant];

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.btn,
        size === 'sm' && styles.small,
        surface,
        { opacity: disabled || loading ? 0.55 : 1 },
        style,
      ]}
      activeOpacity={0.8}
    >
      {loading ? (
        <ActivityIndicator color={color} size="small" />
      ) : (
        <Text numberOfLines={2} style={[styles.label, size === 'sm' && styles.smallLabel, { color }]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: control.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  small: { minHeight: control.sm, paddingVertical: space.xs, paddingHorizontal: space.sm },
  label: { fontWeight: '700', fontSize: font.title, textAlign: 'center' },
  smallLabel: { fontSize: font.body },
});
