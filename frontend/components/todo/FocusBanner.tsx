import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Play, Timer } from 'lucide-react-native';
import { colors, tint } from '../../constants/colors';
import { control, font, icon, radius, space } from '../../constants/layout';
import { useRemaining } from '../../hooks/useRemaining';
import { formatCountdown } from '../../services/focus';
import type { Todo } from '../../services/todos.api';
import { useFocusStore } from '../../store/focusStore';
import { useExpandingCard } from '../ui/ContainerTransform';

// Offers a single place to begin, or the way back into a session already running.
export function FocusBanner({ suggestion, onOpen }: { suggestion?: Todo; onOpen: (todoId: string) => void }) {
  const session = useFocusStore((s) => s.session);
  const target = session ? { id: session.todoId, title: session.title } : suggestion;
  return target ? <Banner target={target} session={session} onOpen={onOpen} /> : null;
}

function Banner({ target, session, onOpen }: {
  target: Pick<Todo, 'id' | 'title'>;
  session: ReturnType<typeof useFocusStore.getState>['session'];
  onOpen: (todoId: string) => void;
}) {
  const view = useRef<View>(null);
  const remaining = useRemaining(session?.endsAt);
  const lead = !session ? 'Start with' : remaining > 0 ? formatCountdown(remaining) : "Time's up";
  const Icon = session ? Timer : Play;
  const cardStyle = session ? { ...styles.banner, ...styles.running } : styles.banner;
  const contents = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={session ? `Return to focus: ${target.title}` : `Start with ${target.title}`}
      onPress={() => expand(() => onOpen(target.id))}
      onPressIn={() => pressHandlers.onPressIn()}
      onPressOut={() => pressHandlers.onPressOut()}
      unstable_pressDelay={60}
      style={styles.content}
    >
      <Icon size={icon.sm} color={colors.accent} strokeWidth={2.2} />
      <Text style={styles.lead}>{lead}</Text>
      <Text style={styles.title} numberOfLines={1}>{target.title}</Text>
    </Pressable>
  );
  const { expand, pressHandlers, pressStyle } = useExpandingCard({
    id: 'focus', view, cardStyle, children: contents, detail: 'focus', params: { todoId: target.id },
  });
  return <Animated.View ref={view} collapsable={false} style={[cardStyle, pressStyle]}>{contents}</Animated.View>;
}

const styles = StyleSheet.create({
  banner: { marginBottom: space.md, borderRadius: radius.md, borderWidth: 1, ...tint(colors.accent) },
  content: { minHeight: control.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md },
  running: { borderColor: colors.accent },
  lead: { color: colors.accent, fontSize: font.body, fontWeight: '800', fontVariant: ['tabular-nums'] },
  title: { flex: 1, minWidth: 0, color: colors.text, fontSize: font.body, fontWeight: '600' },
});
