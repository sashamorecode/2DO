import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { font, icon, space } from '../../constants/layout';

export function EmptyState({ Icon, title, description, action }: {
  Icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.container}>
      <Icon size={icon.xl} color={colors.accentLight} strokeWidth={1.8} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {action ? <View style={{ marginTop: space.sm }}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.xl, gap: space.sm },
  title: { color: colors.text, fontSize: font.heading, fontWeight: '800', textAlign: 'center' },
  description: { color: colors.textMuted, fontSize: font.body, lineHeight: 20, textAlign: 'center' },
});
