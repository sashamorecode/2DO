import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { type Href, useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { icon, space } from '../../constants/layout';
import { leaveDetail } from './ContainerTransform';

// Detail screens are hidden tabs, so the navigator has no back button for them.
export function BackButton({ to, label }: { to: Href; label: string }) {
  const router = useRouter();
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={() => { void leaveDetail(() => router.navigate(to)); }} style={styles.button}>
      <ChevronLeft size={icon.lg} color={colors.text} strokeWidth={2.2} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, marginLeft: space.xs, alignItems: 'center', justifyContent: 'center' },
});
