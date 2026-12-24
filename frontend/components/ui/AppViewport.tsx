import { PropsWithChildren } from 'react';
import { usePathname } from 'expo-router';
import { StyleSheet } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { colors } from '../../constants/colors';
import { Snowfall } from '../theme/Snowfall';

// Own keyboard avoidance once, above navigation, so every screen and its
// controls lay out inside the visible area. Scroll views only reveal focus.
export function AppViewport({ children }: PropsWithChildren) {
  // Drifting snow competes for attention, so it stops while someone is focusing.
  const snowing = usePathname() !== '/focus';
  return (
    <KeyboardAvoidingView behavior="height" style={styles.viewport}>
      {children}
      {snowing ? <Snowfall /> : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: colors.bg },
});
