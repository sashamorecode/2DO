import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WifiOff } from 'lucide-react-native';
import { colors, tint } from '../../constants/colors';
import { font, icon, radius, space } from '../../constants/layout';

export function OfflineBanner({ message }: { message: string }) {
  return (
    <View style={styles.banner}>
      <WifiOff size={icon.sm} color={colors.warning} strokeWidth={2.2} />
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    marginBottom: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    ...tint(colors.warning),
  },
  text: { flex: 1, color: colors.warning, fontSize: font.label, fontWeight: '700' },
});
