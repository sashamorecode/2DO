import React, { createContext, createRef, memo, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { getDefaultHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../constants/colors';
import { avatar, control, radius, space } from '../../constants/layout';
import { containerEase, gentleDuration, pressSpring } from '../../constants/motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';

type Detail = 'todo/[id]' | 'todo/friend/[id]' | 'todo/new' | 'focus';
interface Frame { x: number; y: number; width: number; height: number }
interface Card extends Frame { content: React.ReactNode; frame: Frame; inset: number }
interface Source { view: React.RefObject<View | null>; content: React.RefObject<React.ReactNode> }
interface Handle {
  open: (id: string, detail: Detail, navigate: () => void) => Promise<void>;
  leave: (navigate: () => void) => Promise<void>;
}

const useNativeDriver = Platform.OS !== 'web';
// Android's timing driver indexes a 60 Hz table. Springs use actual frame
// times, including on 120 Hz displays. Clamp at the first crossing so the
// clock never reverses. Opening takes about 320 ms, returning about 250 ms.
const openSpring = { toValue: 1, velocity: 3.06, stiffness: 2, damping: 0.3 };
const closeSpring = { toValue: 0, velocity: -11.5, stiffness: 56.25, damping: 15 };
const fade = { toValue: 0, duration: gentleDuration, easing: Easing.linear };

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
export function useExpandingCard(
  id: string,
  view: React.RefObject<View | null>,
  cardStyle: ViewStyle,
  children: React.ReactNode,
  detail: 'todo/[id]' | 'todo/friend/[id]',
) {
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
      if (host.current) void host.current.open(id, detail, navigate);
      else navigate();
    },
  };
}

// Navigation may stack the incoming tab above or below the outgoing one.
// Move both scenes on one clock. The card has to stay opaque until the list is
// gone, or going back shows the list through the task.
function transition(detail: Detail, clock: Animated.Value, card: Card | null) {
  if (!card) return {
    detail, clock, card,
    listStyle: { opacity: range(clock, 0, 1, 1, 0) },
    detailStyle: { opacity: clock },
  };

  // Native interpolation has no easing option. Sample the curve once so the
  // leading edge and the header travel together, even across a slow JS frame.
  const samples = Array.from({ length: 31 }, (_, i) => i / 30);
  const growth = clock.interpolate({
    inputRange: samples.map((t) => t * 0.84),
    outputRange: samples.map(containerEase),
    extrapolate: 'clamp',
  });
  const top = growth.interpolate({ inputRange: [0, 1], outputRange: [card.y, 0] });
  return {
    detail, clock, card, growth, top,
    listStyle: { opacity: range(clock, 0.12, 0.19, 1, 0) },
    detailStyle: {
      opacity: range(clock, 0.12, 0.18, 0, 1),
      transform: [{ translateY: top }],
    },
  };
}

function range(clock: Animated.Value, start: number, end: number, from: number, to: number) {
  return clock.interpolate({ inputRange: [start, end], outputRange: [from, to], extrapolate: 'clamp' });
}

export const DetailMotion = createContext<Animated.Value | null>(null);
// Each part starts while the card is still opening, so it never shows an empty sheet.
const parts = { title: 0.22, priority: 0.15, dates: 0.19, steps: 0.24, notes: 0.30, save: 0.36 };

// These wrappers stay mounted at rest so a transition never resets a field,
// scroll offset or the form's focus/blur subscription.
export function DetailPart({ name, children }: { name: keyof typeof parts; children: React.ReactNode }) {
  const clock = useContext(DetailMotion);
  const style = useMemo(() => {
    if (!clock) return;
    if (name === 'title') return { opacity: range(clock, parts.title, 0.28, 0, 1) };
    const start = parts[name];
    return {
      opacity: range(clock, start, start + 0.20, 0, 1),
      transform: [{ translateY: clock.interpolate({
        inputRange: [start, start + 0.16, start + 0.32, start + 0.47],
        outputRange: [space.xl, space.sm, space.xxs, 0],
        extrapolate: 'clamp',
      }) }],
    };
  }, [clock, name]);
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function useContainerTransform(bottomInset: number) {
  const reducedMotion = useReducedMotion();
  const pathname = usePathname();
  const router = useRouter();
  const root = useRef<View>(null);
  const insets = useSafeAreaInsets();
  const frame = useRef<Frame>({ x: 0, y: 0, width: 0, height: 0 });
  const [flight, setFlight] = useState<ReturnType<typeof transition> | null>(null);
  const busy = useRef(false);
  const onArrive = useRef<(() => void) | null>(null);

  useLayoutEffect(() => { onArrive.current?.(); }, [pathname]);

  function measure(id: string): Promise<Card | null> {
    const source = sources.get(id);
    const view = source?.view.current;
    if (!view) return Promise.resolve(null);
    return Promise.race([
      new Promise<Card | null>((resolve) => {
        view.measureInWindow((x, y, width, height) => {
          const bounds = frame.current;
          const top = y - bounds.y;
          const left = x - bounds.x;
          const visible = width > 0 && height > 0 && left + width > 0 && left < bounds.width
            && top + height > 0 && top < bounds.height && view === source.view.current;
          resolve(visible ? {
            x: left, y: top, width, height, frame: bounds, inset: insets.top, content: source.content.current,
          } : null);
        });
      }),
      // Native layout may never reply; opening the task must not depend on it.
      wait(64).then(() => null),
    ]).catch((error) => {
      console.warn('Could not measure the task card', error);
      return null;
    });
  }

  async function swapScreen(navigate: () => void) {
    const arrived = new Promise<void>((resolve) => { onArrive.current = resolve; });
    navigate();
    await Promise.race([arrived, wait(500)]);
    onArrive.current = null;
    await painted();
  }

  function animate(clock: Animated.Value, motion: typeof openSpring | typeof fade) {
    const animation = 'duration' in motion
      ? Animated.timing(clock, { ...motion, useNativeDriver })
      : Animated.spring(clock, { ...motion, overshootClamping: true, useNativeDriver });
    return new Promise<void>((resolve) => {
      animation.start(() => {
        clock.setValue(motion.toValue);
        resolve();
      });
    });
  }

  async function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } finally {
      busy.current = false;
      setFlight(null);
    }
  }

  async function open(id: string, detail: Detail, navigate: () => void) {
    await run(async () => {
      const from = reducedMotion ? null : await measure(id);
      if (!from) {
        await swapScreen(navigate);
        return;
      }
      const clock = new Animated.Value(0);
      setFlight(transition(detail, clock, from));
      // Commit the form and header before the first frame of travel.
      await swapScreen(navigate);
      await animate(clock, openSpring);
    });
  }

  async function leave(navigate: () => void) {
    // A slow save can finish after the person has already gone back themselves.
    if (pathname === '/') return;
    await run(async () => {
      if (!/^\/(todo|focus)/.test(pathname)) {
        await swapScreen(navigate);
        return;
      }
      const detail = pathname === '/focus' ? 'focus' : pathname === '/todo/new' ? 'todo/new'
        : pathname.startsWith('/todo/friend/') ? 'todo/friend/[id]' : 'todo/[id]';
      const clock = new Animated.Value(1);
      setFlight(transition(detail, clock, null));
      // Blur starts autosave. Hold the real, still populated editor above the
      // list until the optimistic row has committed in its new position.
      await swapScreen(navigate);
      const to = reducedMotion ? null : await measure(pathname.split('/').pop()!);
      if (!to) {
        await animate(clock, fade);
        return;
      }
      setFlight(transition(detail, clock, to));
      await painted();
      await animate(clock, closeSpring);
    });
  }

  useImperativeHandle(host, () => ({ open, leave }));

  // The system back button leaves the same way as the one in the header.
  useEffect(() => {
    if (!flight && !/^\/(todo|focus)/.test(pathname)) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      void leaveDetail(() => router.navigate('/(app)'));
      return true;
    });
    return () => subscription.remove();
  }, [flight, pathname, router]);

  const overlay = (
    <View
      ref={root}
      collapsable={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID={flight ? 'container-transform' : undefined}
      onLayout={() => root.current?.measureInWindow((x, y, width, height) => { frame.current = { x, y, width, height }; })}
      style={[styles.root, { bottom: bottomInset, pointerEvents: flight ? 'auto' : 'none' }]}
    >
      {flight?.card ? (
        <MovingCard flight={flight} />
      ) : null}
    </View>
  );
  return { flight, overlay };
}

// The card mounts once per flight. New interpolation objects during travel
// would rebuild the native animation graph and could flash for one frame.
const MovingCard = memo(function MovingCard({ flight }: {
  flight: Extract<ReturnType<typeof transition>, { card: Card }>;
}) {
  const { card, clock, growth, top, detail } = flight;
  const { frame, inset } = card;
  // The read-only screen puts the owner row above the task title.
  const titleTop = getDefaultHeaderHeight(frame, false, inset) + (
    detail === 'todo/friend/[id]' ? space.xs + avatar.md + 4 * space.md : space.xxl
  );
  const titleLeft = detail === 'todo/[id]' ? space.md - control.sm : 0;
  const between = (start: number, end: number) => growth.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, {
        opacity: clock.interpolate({ inputRange: [0, 0.16, 0.30, 1], outputRange: [0, 0.35, 0, 0] }),
      }]} />
      {/* Two opposing translations reveal the sheet without stretching its corners. */}
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.window, { transform: [
          { translateX: between(card.x + card.width / 2 - frame.width / 2, 0) },
          { translateY: top },
          { scaleX: between(card.width / frame.width, 1) },
        ] }]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.sheet, {
          opacity: range(clock, 0.19, 0.31, 1, 0), transform: [{ translateY: between(card.height - frame.height, 0) }],
        }]}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.cardColor, { opacity: between(1, 0) }]} />
        </Animated.View>
      </Animated.View>
      {/* Tuck the checkbox away as the title moves into the input's inset.
          Once aligned, the card text and the real field track the same edge. */}
      <Animated.View style={[styles.content, {
        left: card.x, width: card.width, opacity: range(clock, 0.23, 0.30, 1, 0),
        transform: [{ translateY: growth.interpolate({
          inputRange: [0, 0.68, 1],
          outputRange: [card.y, card.y * 0.32 + titleTop, titleTop],
        }) }],
      }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.outline, { opacity: range(clock, 0, 0.08, 1, 0) }]} />
        <Animated.View style={{ transform: [{ translateX: range(clock, 0.04, 0.26, 0, titleLeft) }] }}>
          {card.content}
        </Animated.View>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  scrim: { backgroundColor: '#000' },
  window: { overflow: 'hidden', borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
  sheet: { overflow: 'hidden', borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md, backgroundColor: colors.bg },
  cardColor: { backgroundColor: colors.surface },
  content: { position: 'absolute', top: 0, overflow: 'hidden' },
  outline: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  // The moving surface draws the card's background and border.
  bare: { backgroundColor: 'transparent', borderColor: 'transparent', marginBottom: 0 },
});
