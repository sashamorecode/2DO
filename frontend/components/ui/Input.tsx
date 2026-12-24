import React from 'react';
import { TextInput, Text, View, StyleSheet, TextInputProps } from 'react-native';
import { colors } from '../../constants/colors';
import { control, font, radius, space } from '../../constants/layout';

interface Props extends TextInputProps {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<TextInput, Props>(function Input({ label, error, style, ...rest }, ref) {
  return (
    <View style={styles.wrapper}>
      {label && <Text style={styles.label}>{label}</Text>}
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={error}
        style={[styles.input, error && styles.inputError, style]}
        placeholderTextColor={colors.textMuted}
        {...rest}
      />
      {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: { marginBottom: space.md },
  label: {
    color: colors.textMuted,
    fontSize: font.label,
    marginBottom: space.sm,
    fontWeight: '600',
  },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.md,
    minHeight: control.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    fontSize: font.title,
    borderWidth: 1,
    borderColor: colors.border,
  },
  inputError: { borderColor: colors.error },
  error: { color: colors.error, fontSize: font.caption, marginTop: space.xs, fontWeight: '600' },
});
