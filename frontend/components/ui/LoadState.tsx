import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/colors';
import { font, radius, space } from '../../constants/layout';
import { Button } from './Button';

export function LoadState({ title, description, loading, onRetry }: {
  title: string;
  description?: string;
  loading?: boolean;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.panel}>
      {loading ? <ActivityIndicator color={colors.accent} /> : null}
      <Text accessibilityLiveRegion="polite" style={styles.title}>{title}</Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginBottom: space.sm, padding: space.lg, gap: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: font.title, fontWeight: '700' },
  description: { color: colors.textMuted, fontSize: font.body, lineHeight: 20 },
});
