import { Easing as RNEasing, Platform } from 'react-native';
import { Easing, FadeIn, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';

// One curve vocabulary for the whole app. Reduced-motion variants stay gentle
// (short fades, no travel) rather than switching motion off entirely, so state
// changes remain legible. Pick the variant per call site with useReducedMotion().
export const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
export const easeInOut = Easing.bezier(0.77, 0, 0.175, 1);
// Navigation and card transitions run on RN Animated, which needs RN's own Easing.
export const navEaseOut = RNEasing.bezier(0.23, 1, 0.32, 1);
// Starts with weight and settles long: a surface being moved, not a fade.
export const containerEase = RNEasing.bezier(0.2, 0, 0, 1);
export const pressSpring = { mass: 0.4, stiffness: 420, damping: 20 };

export const gentleDuration = 120;

// Reanimated's web cleanup leaves position: absolute on anything that entered
// with custom initial values, so the row would cover its neighbours. Web fades.
export const rowEnter = Platform.OS === 'web'
  ? FadeIn.duration(200).easing(easeOut)
  : FadeInDown.duration(200).easing(easeOut).withInitialValues({ transform: [{ translateY: 6 }] });
export const listLayout = LinearTransition.duration(240).easing(easeOut);
export const disclosureEnter = FadeIn.duration(180).easing(easeOut);
export const disclosureExit = FadeOut.duration(120).easing(easeInOut);

export const gentleEnter = FadeIn.duration(gentleDuration);
export const gentleExit = FadeOut.duration(gentleDuration);
export const gentleLayout = LinearTransition.duration(gentleDuration);
