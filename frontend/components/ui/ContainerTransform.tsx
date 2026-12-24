import React, { createRef, memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

const OPEN = 320;
// By now the card fills all but a sliver. Mounting the form any sooner would
// drop frames while it is still visibly moving.
const COVERED = 220;
const CLOSE = 300;
const FADE = 120;
// Moves views on the UI thread without a React or layout pass per frame, which
// Reanimated needs for every update. It can only drive transforms and opacity.
const useNativeDriver = Platform.OS !== 'web';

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
  const scale = useRef(new Animated.Value(1)).current;
  useLayoutEffect(() => { content.current = <View style={[cardStyle, styles.bare]}>{children}</View>; });
  useEffect(() => {
    const source = { view, content };
    sources.set(id, source);
    return () => { if (sources.get(id) === source) sources.delete(id); };
  }, [id, view]);

  return {
    pressStyle: { transform: [{ scale }] },
    pressHandlers: {
      onPressIn: () => { if (!reducedMotion) Animated.spring(scale, { toValue: 0.975, ...pressSpring, useNativeDriver }).start(); },
      onPressOut: () => { Animated.spring(scale, { toValue: 1, ...pressSpring, useNativeDriver }).start(); },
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
  const flight = useRef(0);
  const busy = useRef(false);
  const onArrive = useRef<(() => void) | null>(null);
  const growth = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;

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

  function animate(value: Animated.Value, toValue: number, duration: number) {
    Animated.timing(value, { toValue, duration, easing: containerEase, useNativeDriver }).start();
  }

  async function fadeAway() {
    animate(opacity, 0, FADE);
    await wait(FADE + 20);
  }

  function show(next: Card) {
    flight.current += 1;
    setCard(next);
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
      growth.setValue(0);
      opacity.setValue(1);
      show(from);
      await painted();
      animate(growth, 1, OPEN);
      await wait(COVERED);
      await swapScreen(navigate);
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
      growth.setValue(1);
      opacity.setValue(0);
      // The hidden list cannot be measured yet, but at full size only the inset matters.
      show({ x: space.lg, y: 0, width: frame.width - 2 * space.lg, height: 0, content: sources.get(id)?.content.current });
      await painted();
      animate(opacity, 1, FADE);
      await wait(FADE);
      await swapScreen(navigate);
      const to = await measure(id);
      if (!to) {
        await fadeAway();
        return;
      }
      // Natively driven values reach JavaScript late, and the new views start from there.
      opacity.setValue(1);
      show(to);
      await painted();
      animate(growth, 0, CLOSE);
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
        <MovingCard key={flight.current} card={card} frame={frame} titleTop={titleTop} growth={growth} opacity={opacity} />
      ) : null}
    </View>
  );
}

// Memoised, and remounted for each flight: re-rendering would rebuild the native
// animation nodes behind these views, which can show for a frame mid-motion.
const MovingCard = memo(function MovingCard({ card, frame, titleTop, growth, opacity }: {
  card: Card;
  frame: { width: number; height: number };
  titleTop: number;
  growth: Animated.Value;
  opacity: Animated.Value;
}) {
  const between = (start: number, end: number) => growth.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  return (
    <Animated.View testID="container-transform" style={[StyleSheet.absoluteFill, { opacity }]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: between(0, 0.4) }]} />
      {/* Resizing would need layout, and scaling would squash the corners. Instead a
          full-size window slides down to the card's top edge, and a sheet inside it
          slides up until its bottom edge meets the card's. */}
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.window, { transform: [
          { translateX: between(card.x + card.width / 2 - frame.width / 2, 0) },
          { translateY: between(card.y, 0) },
          { scaleX: between(card.width / frame.width, 1) },
        ] }]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.sheet, { transform: [{ translateY: between(card.height - frame.height, 0) }] }]}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.cardColor, { opacity: between(1, 0) }]} />
        </Animated.View>
      </Animated.View>
      <Animated.View
        style={[styles.content, { left: card.x, width: card.width, transform: [{ translateY: between(card.y, titleTop) }] }]}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.outline, { opacity: growth.interpolate({ inputRange: [0, 0.15, 1], outputRange: [1, 0, 0] }) }]}
        />
        {card.content}
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  scrim: { backgroundColor: '#000' },
  window: { overflow: 'hidden', borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
  sheet: { overflow: 'hidden', borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md, backgroundColor: colors.bg },
  cardColor: { backgroundColor: colors.surface },
  content: { position: 'absolute', top: 0 },
  outline: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  // The moving surface draws the card's background and border.
  bare: { backgroundColor: 'transparent', borderColor: 'transparent', marginBottom: 0 },
});
