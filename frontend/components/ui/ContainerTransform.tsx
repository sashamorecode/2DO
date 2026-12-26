import React, { createContext, createRef, memo, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useNavigation, usePathname, useRouter } from 'expo-router';
import { CommonActions } from '@react-navigation/native';
import { getDefaultHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../constants/colors';
import { avatar, control, radius, space } from '../../constants/layout';
import { containerEase, gentleDuration, pressSpring } from '../../constants/motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';

type Detail = 'todo/[id]' | 'todo/friend/[id]' | 'todo/new' | 'focus';
interface Frame { x: number; y: number; width: number; height: number }
interface Look extends Pick<ViewStyle, 'backgroundColor' | 'borderColor'> { content: React.ReactNode }
interface Card extends Frame, Look { frame: Frame; inset: number }
interface Source { view: React.RefObject<View | null>; card: React.RefObject<Look> }
interface Handle {
  open: (id: string, detail: Detail, navigate: () => void) => Promise<void>;
  leave: (navigate: () => void) => Promise<void>;
}

const useNativeDriver = Platform.OS !== 'web';
// Android's timing driver indexes a 60 Hz table. Springs use actual frame
// times, including on 120 Hz displays. These cross the target at a near even
// pace after the given time, and are clamped there so they never reverse.
const pace = (ms: number) => {
  const speed = 320 / ms;
  return { velocity: 3.06 * speed, stiffness: 2 * speed ** 2, damping: 0.3 * speed };
};
const grow = { toValue: 1, ...pace(280) };
const arrive = { toValue: 1, ...pace(460) };
const shrink = { toValue: 0, velocity: -13.1, stiffness: 72.6, damping: 17 };
// Long enough to still be going when the card starts to fold.
const depart = { toValue: 0, ...pace(210), velocity: -pace(210).velocity };
const fade = { toValue: 0, duration: gentleDuration, easing: Easing.linear };

const sources = new Map<string, Source>();
const host = createRef<Handle>();

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
const frame = () => new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });

/** Go back to the list, folding the open task into its card if that is on screen. */
export async function leaveDetail(navigate: () => void): Promise<void> {
  if (host.current) await host.current.leave(navigate);
  else navigate();
}

/** Lets a list card sink under the finger and grow into the screen it opens. */
export function useExpandingCard({ id, view, cardStyle, children, detail, params }: {
  id: string;
  view: React.RefObject<View | null>;
  cardStyle: ViewStyle;
  children: React.ReactNode;
  detail: Detail;
  params: Record<string, string>;
}) {
  const reducedMotion = useReducedMotion();
  const navigation = useNavigation();
  const card = useRef<Look>({ content: null });
  const scale = useRef(new Animated.Value(1)).current;
  useLayoutEffect(() => {
    card.current = {
      content: <View style={[cardStyle, styles.bare]}>{children}</View>,
      backgroundColor: cardStyle.backgroundColor,
      borderColor: cardStyle.borderColor,
    };
  });
  useEffect(() => {
    const source = { view, card };
    sources.set(id, source);
    return () => { if (sources.get(id) === source) sources.delete(id); };
  }, [id, view]);

  return {
    pressStyle: { transform: [{ scale }] },
    pressHandlers: {
      onPressIn: () => {
        if (!reducedMotion) Animated.spring(scale, { toValue: 0.975, ...pressSpring, useNativeDriver }).start();
        // Build the hidden screen while the finger is still down, so letting go
        // only has to move it.
        const source = navigation.getState()?.routes.find((route) => route.name === detail)?.key;
        if (source) navigation.dispatch({ ...CommonActions.setParams(params), source });
      },
      onPressOut: () => { Animated.spring(scale, { toValue: 1, ...pressSpring, useNativeDriver }).start(); },
    },
    expand: (navigate: () => void) => {
      if (host.current) void host.current.open(id, detail, navigate);
      else navigate();
    },
  };
}

/**
 * The card and the screen's own parts run on separate clocks. The card answers
 * the tap at once, and the parts follow as soon as the screen is there.
 * `swap` is the moment the card's text and the real title trade places.
 */
interface Motion {
  card: Animated.Value;
  parts: Animated.Value;
  swap: Animated.AnimatedInterpolation<number>;
  /** Sideways knock the whole screen takes as each part lands. */
  jolt: Animated.AnimatedInterpolation<number> | number;
  travel: typeof slam;
}

const samples = Array.from({ length: 61 }, (_, i) => i / 60);
const starts = { first: 0, second: 0.09, third: 0.18, fourth: 0.27, last: 0.36 };
const flightTime = 0.2;

// A hit rings like a struck spring: hard at first, gone within a few frames.
const ring = (sinceHit: number) => (sinceHit <= 0 ? 0 : Math.exp(-13 * sinceHit) * Math.sin(20 * sinceHit));

// Still speeding up when it reaches its place, so it stops by hitting it.
function slam(clock: number, start: number) {
  const flown = Math.min(1, Math.max(0, (clock - start) / flightTime));
  return { away: 1 - flown ** 1.6, recoil: ring(clock - start - flightTime) };
}

function fling(clock: number, start: number) {
  return { away: Math.min(1, Math.max(0, (1 - clock - start * 0.4) / 0.5)) ** 1.6, recoil: 0 };
}

function openingMotion(): Motion {
  const parts = new Animated.Value(0);
  return { card: new Animated.Value(0), parts, swap: range(parts, 0.03, 0.13, 0, 1), travel: slam, jolt: parts.interpolate({
    inputRange: samples,
    outputRange: samples.map((clock) => -9 * Object.values(starts).reduce((sum, start) => sum + ring(clock - start - flightTime), 0)),
  }) };
}

// On the way back the title stays until the row has been measured and the card
// is there to take it over.
function closingMotion(): Motion {
  const card = new Animated.Value(1);
  return { card, parts: new Animated.Value(1), swap: range(card, 0.3, 0.55, 0, 1), travel: fling, jolt: 0 };
}

// Navigation may stack the incoming tab above or below the outgoing one.
// Move both scenes on one clock. The card has to stay opaque until the list is
// gone, or going back shows the list through the task.
function transition(detail: Detail, motion: Motion, card: Card | null) {
  if (!card) return {
    detail, motion, card,
    listStyle: { opacity: range(motion.card, 0, 1, 1, 0) },
    detailStyle: { opacity: motion.card },
  };

  // Native interpolation has no easing option. Sample the curve once so the
  // leading edge and the header travel together, even across a slow JS frame.
  const growth = motion.card.interpolate({
    inputRange: samples,
    outputRange: samples.map(containerEase),
    extrapolate: 'clamp',
  });
  const top = growth.interpolate({ inputRange: [0, 1], outputRange: [card.y, 0] });
  return {
    detail, motion, card, growth, top,
    listStyle: { opacity: range(motion.card, 0.12, 0.19, 1, 0) },
    detailStyle: {
      opacity: range(motion.card, 0.12, 0.18, 0, 1),
      transform: [{ translateY: top }, { translateX: motion.jolt }],
    },
  };
}

function range(clock: Animated.Value | Animated.AnimatedInterpolation<number>, start: number, end: number, from: number, to: number) {
  return clock.interpolate({ inputRange: [start, end], outputRange: [from, to], extrapolate: 'clamp' });
}

export const DetailMotion = createContext<Motion | null>(null);

// These wrappers stay mounted at rest so a transition never resets a field,
// scroll offset or the form's focus/blur subscription.
export function DetailPart({ order, children }: { order: 'title' | keyof typeof starts; children: React.ReactNode }) {
  const motion = useContext(DetailMotion);
  const { width } = useWindowDimensions();
  const style = useMemo(() => {
    if (!motion) return;
    if (order === 'title') return { opacity: range(motion.swap, 0.25, 0.85, 0, 1) };
    const path = samples.map((clock) => motion.travel(clock, starts[order]));
    return { transform: [
      { translateX: motion.parts.interpolate({ inputRange: samples, outputRange: path.map(({ away, recoil }) => away * width - 22 * recoil) }) },
      { rotate: motion.parts.interpolate({ inputRange: samples, outputRange: path.map(({ away, recoil }) => `${3 * Math.min(1, away * 3) - 2.5 * recoil}deg`) }) },
    ] };
  }, [motion, order, width]);
  return <Animated.View style={style}>{children}</Animated.View>;
}

const LeadOpacity = createContext<Animated.AnimatedInterpolation<number> | number>(1);

/** The tick box or icon before a card's title. The form has no room for it, so it
 * fades as the title moves over, instead of sliding off the edge. */
export function CardLead({ children }: { children: React.ReactNode }) {
  return <Animated.View style={{ opacity: useContext(LeadOpacity) }}>{children}</Animated.View>;
}

export function useContainerTransform(bottomInset: number) {
  const reducedMotion = useReducedMotion();
  const pathname = usePathname();
  const router = useRouter();
  const root = useRef<View>(null);
  const insets = useSafeAreaInsets();
  const area = useRef<Frame>({ x: 0, y: 0, width: 0, height: 0 });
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
          const bounds = area.current;
          const top = y - bounds.y;
          const left = x - bounds.x;
          const visible = width > 0 && height > 0 && left + width > 0 && left < bounds.width
            && top + height > 0 && top < bounds.height && view === source.view.current;
          resolve(visible ? {
            ...source.card.current, x: left, y: top, width, height, frame: bounds, inset: insets.top,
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
    await frame();
  }

  function animate(clock: Animated.Value, pacing: typeof grow | typeof fade) {
    const animation = 'duration' in pacing
      ? Animated.timing(clock, { ...pacing, useNativeDriver })
      : Animated.spring(clock, { ...pacing, overshootClamping: true, useNativeDriver });
    return new Promise<void>((resolve) => {
      animation.start(() => {
        clock.setValue(pacing.toValue);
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
      const motion = openingMotion();
      setFlight(transition(detail, motion, from));
      await frame();
      const grown = animate(motion.card, grow);
      // Let the card set off before the screen change occupies this thread.
      await frame();
      await swapScreen(navigate);
      await Promise.all([grown, animate(motion.parts, arrive)]);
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
      const motion = closingMotion();
      setFlight(transition(detail, motion, null));
      await frame();
      if (!reducedMotion) void animate(motion.parts, depart);
      // Blur starts autosave. The title waits until the optimistic row has
      // committed in its new position.
      await swapScreen(navigate);
      await frame();
      const to = reducedMotion ? null : await measure(pathname.split('/').pop()!);
      if (!to) {
        await animate(motion.card, fade);
        return;
      }
      setFlight(transition(detail, motion, to));
      await frame();
      await animate(motion.card, shrink);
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
      onLayout={() => root.current?.measureInWindow((x, y, width, height) => { area.current = { x, y, width, height }; })}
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
  const { card, motion, growth, top, detail } = flight;
  const { frame, inset } = card;
  const header = getDefaultHeaderHeight(frame, false, inset);
  // The read-only screen puts the owner row above the task title, and the focus
  // screen has the title in its header.
  const titleTop = detail === 'focus' ? (header + inset - card.height) / 2
    : detail === 'todo/friend/[id]' ? header + space.xs + avatar.md + 4 * space.md : header + space.xxl;
  const titleLeft = detail === 'todo/[id]' ? space.md - control.sm : 0;
  const between = (start: number, end: number) => growth.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, {
        opacity: motion.card.interpolate({ inputRange: [0, 0.16, 0.30, 1], outputRange: [0, 0.35, 0, 0] }),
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
          opacity: range(motion.swap, 0, 1, 1, 0), transform: [{ translateY: between(card.height - frame.height, 0) }],
        }]}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: card.backgroundColor, opacity: between(1, 0) }]} />
        </Animated.View>
      </Animated.View>
      {/* Tuck the checkbox away as the title moves into the input's inset.
          Once aligned, the card text and the real field track the same edge. */}
      <Animated.View style={[styles.content, {
        left: card.x, width: card.width,
        // The banner's text does not line up with the header, so it leaves first.
        opacity: detail === 'focus' ? range(motion.swap, 0, 0.45, 1, 0) : range(motion.swap, 0.35, 0.95, 1, 0),
        transform: [{ translateY: growth.interpolate({
          inputRange: [0, 0.68, 1],
          outputRange: [card.y, card.y * 0.32 + titleTop, titleTop],
        }) }],
      }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.outline, { borderColor: card.borderColor, opacity: range(motion.card, 0, 0.08, 1, 0) }]} />
        <Animated.View style={{ transform: [{ translateX: range(motion.card, 0.04, 0.26, 0, titleLeft) }] }}>
          <LeadOpacity.Provider value={titleLeft ? range(motion.card, 0.04, 0.16, 1, 0) : 1}>
            {card.content}
          </LeadOpacity.Provider>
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
  content: { position: 'absolute', top: 0 },
  outline: { borderWidth: 1, borderRadius: radius.md },
  // The moving surface draws the card's background and border.
  bare: { backgroundColor: 'transparent', borderColor: 'transparent', marginBottom: 0 },
});
