import React, { createRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { interpolate, interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { colors } from '../../constants/colors';
import { radius, space } from '../../constants/layout';
import { containerEase, pressSpring } from '../../constants/motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';

interface Card { x: number; y: number; width: number; height: number; content: React.ReactNode }
interface Source { view: React.RefObject<View | null>; content: React.RefObject<React.ReactNode> }
interface Handle {
  open: (id: string, navigate: () => void) => Promise<void>;
  leave: (navigate: () => void) => Promise<void>;
}

const OPEN = 380;
// Mounting a form takes a while. Starting once the card is well on its way keeps
// the first, fastest part of the motion clear and still has the form ready in time.
// On web the mount blocks the animation itself, so it waits for the slow tail.
const MOUNT = Platform.OS === 'web' ? 240 : 120;
// By now the card fills all but a sliver, so revealing the screen cannot show a seam.
const COVERED = 250;
const CLOSE = 320;
const FADE = 140;

const sources = new Map<string, Source>();
const host = createRef<Handle>();

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
// Two frames: one to commit the new views and one to draw them.
const painted = () => new Promise<void>((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
});

/** Go back to the list, folding the open task into its card if that is on screen. */
export async function leaveDetail(navigate: () => void): Promise<void> {
  if (host.current) await host.current.leave(navigate);
  else navigate();
}

/** Lets a list card sink under the finger and grow into the screen it opens. */
export function useExpandingCard(id: string, view: React.RefObject<View | null>, cardStyle: ViewStyle, children: React.ReactNode) {
  const reducedMotion = useReducedMotion();
  const content = useRef<React.ReactNode>(null);
  const scale = useSharedValue(1);
  // The moving surface draws the card's own background and border.
  useLayoutEffect(() => { content.current = <View style={[cardStyle, styles.bare]}>{children}</View>; });
  useEffect(() => {
    const source = { view, content };
    sources.set(id, source);
    return () => { if (sources.get(id) === source) sources.delete(id); };
  }, [id, view]);

  return {
    pressStyle: useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] })),
    pressHandlers: {
      onPressIn: () => { if (!reducedMotion) scale.value = withSpring(0.975, pressSpring); },
      onPressOut: () => { scale.value = withSpring(1, pressSpring); },
    },
    expand: (navigate: () => void) => {
      if (host.current) void host.current.open(id, navigate);
      else navigate();
    },
  };
}

/**
 * Draws the surface that carries a card into its detail screen and back. The
 * screens are swapped beneath it, and the task's text rides along to the title
 * field, so there is something to follow the whole way.
 */
export function ContainerTransform({ bottomInset }: { bottomInset: number }) {
  const reducedMotion = useReducedMotion();
  const pathname = usePathname();
  const router = useRouter();
  const root = useRef<View>(null);
  // Lines the card's title up with the title field, below the header and its label.
  const titleTop = useSafeAreaInsets().top + (Platform.OS === 'ios' ? 44 : 64) + 30;
  const [frame, setFrame] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [card, setCard] = useState<Card | null>(null);
  const busy = useRef(false);
  const onArrive = useRef<(() => void) | null>(null);
  const growth = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => { onArrive.current?.(); }, [pathname]);

  function measure(id: string): Promise<Card | null> {
    const source = sources.get(id);
    if (!source?.view.current) return Promise.resolve(null);
    const { view, content } = source;
    return Promise.race([
      new Promise<Card | null>((resolve) => {
        view.current!.measureInWindow((x, y, width, height) => {
          const top = y - frame.y;
          const visible = width > 0 && height > 0 && top + height > 0 && top < frame.height;
          resolve(visible ? { x: x - frame.x, y: top, width, height, content: content.current } : null);
        });
      }),
      // Native layout may never reply; opening the task must not depend on it.
      wait(100).then(() => null),
    ]);
  }

  async function swapScreen(navigate: () => void) {
    const arrived = new Promise<void>((resolve) => { onArrive.current = resolve; });
    navigate();
    await Promise.race([arrived, wait(500)]);
    onArrive.current = null;
    await painted();
  }

  async function fadeAway() {
    opacity.value = withTiming(0, { duration: FADE });
    await wait(FADE + 20);
  }

  async function run(transition: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    try {
      await transition();
    } finally {
      busy.current = false;
      setCard(null);
    }
  }

  async function open(id: string, navigate: () => void) {
    if (reducedMotion) {
      navigate();
      return;
    }
    await run(async () => {
      const from = await measure(id);
      if (!from) {
        navigate();
        return;
      }
      growth.value = 0;
      opacity.value = 1;
      setCard(from);
      await painted();
      growth.value = withTiming(1, { duration: OPEN, easing: containerEase });
      const covered = wait(COVERED);
      await wait(MOUNT);
      await swapScreen(navigate);
      await covered;
      await fadeAway();
    });
  }

  async function leave(navigate: () => void) {
    // A slow save can finish after the person has already gone back themselves.
    if (reducedMotion || pathname === '/') {
      navigate();
      return;
    }
    await run(async () => {
      const id = pathname.split('/').pop()!;
      growth.value = 1;
      opacity.value = 0;
      // The hidden list cannot be measured yet, but at full size only the inset matters.
      setCard({ x: space.lg, y: 0, width: frame.width - 2 * space.lg, height: 0, content: sources.get(id)?.content.current });
      await painted();
      opacity.value = withTiming(1, { duration: FADE });
      await wait(FADE);
      await swapScreen(navigate);
      const to = await measure(id);
      if (!to) {
        await fadeAway();
        return;
      }
      setCard(to);
      await painted();
      growth.value = withTiming(0, { duration: CLOSE, easing: containerEase });
      await wait(CLOSE + 20);
    });
  }

  useImperativeHandle(host, () => ({ open, leave }));

  // The system back button leaves the same way as the one in the header.
  useEffect(() => {
    if (!/^\/(todo|focus)/.test(pathname)) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void leaveDetail(() => router.navigate('/(app)'));
      return true;
    });
    return () => subscription.remove();
  }, [pathname, router]);

  const scrim = useAnimatedStyle(() => ({ opacity: opacity.value * growth.value * 0.4 }));
  const surface = useAnimatedStyle(() => {
    if (!card) return {};
    const progress = growth.value;
    return {
      opacity: opacity.value,
      left: interpolate(progress, [0, 1], [card.x, 0]),
      top: interpolate(progress, [0, 1], [card.y, 0]),
      width: interpolate(progress, [0, 1], [card.width, frame.width]),
      height: interpolate(progress, [0, 1], [card.height, frame.height]),
      borderRadius: interpolate(progress, [0, 0.7, 1], [radius.md, radius.lg, 0]),
      backgroundColor: interpolateColor(progress, [0, 1], [colors.surface, colors.bg]),
      borderColor: interpolateColor(progress, [0, 0.8, 1], [colors.border, colors.border, colors.bg]),
    };
  }, [card, frame]);
  // One less than the target: positions inside the surface start within its border.
  const content = useAnimatedStyle(() => ({
    left: (card?.x ?? 0) * growth.value - 1,
    top: titleTop * growth.value - 1,
  }), [card, titleTop]);

  return (
    <View
      ref={root}
      collapsable={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      onLayout={() => root.current?.measureInWindow((x, y, width, height) => setFrame({ x, y, width, height }))}
      style={[styles.root, { bottom: bottomInset, pointerEvents: card ? 'auto' : 'none' }]}
    >
      {card ? (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrim]} />
          <Animated.View testID="container-transform" style={[styles.surface, surface]}>
            <Animated.View style={[styles.content, { width: card.width }, content]}>
              {card.content}
            </Animated.View>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  scrim: { backgroundColor: '#000' },
  surface: { position: 'absolute', overflow: 'hidden', borderWidth: 1 },
  content: { position: 'absolute' },
  bare: { backgroundColor: 'transparent', borderColor: 'transparent' },
});
