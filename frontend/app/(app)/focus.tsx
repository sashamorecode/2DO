import React, { useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Users } from 'lucide-react-native';
import { celebrate } from '../../components/completion/Celebration';
import { DateLabels } from '../../components/todo/DateLabels';
import { Button } from '../../components/ui/Button';
import { CheckBox } from '../../components/ui/CheckBox';
import { DetailPart, leaveDetail } from '../../components/ui/ContainerTransform';
import { KeyboardAwareScrollView } from '../../components/ui/KeyboardAwareScrollView';
import { LoadState } from '../../components/ui/LoadState';
import { Screen } from '../../components/ui/Screen';
import { colors, tint } from '../../constants/colors';
import { control, font, icon, radius, space } from '../../constants/layout';
import { useRemaining } from '../../hooks/useRemaining';
import { useTodayKey } from '../../hooks/useTodayKey';
import { AppDialog } from '../../services/appDialog';
import { formatCountdown, rankForFocus } from '../../services/focus';
import { doDateInDays } from '../../services/timezone';
import { countDoneOn } from '../../services/todoDates';
import { Todo } from '../../services/todos.api';
import { fetchTodos, useOfflineTodoOps } from '../../services/todos.api.offline';
import { useAuthStore } from '../../store/authStore';
import { useFocusStore } from '../../store/focusStore';

const RING = 176;
const RADIUS = RING / 2 - 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function FocusScreen() {
  const params = useLocalSearchParams<{ todoId?: string }>();
  const router = useRouter();
  const timezone = useAuthStore((s) => s.user?.timezone);
  const todayKey = useTodayKey(timezone);
  const pending = useQuery({ queryKey: ['todos', 'pending'], queryFn: ({ client }) => fetchTodos(client, 'pending') });
  const [note, setNote] = useState('');

  const ranked = rankForFocus(pending.data ?? [], todayKey, timezone);
  const todoId = params.todoId ?? ranked[0]?.id;
  const position = ranked.findIndex((todo) => todo.id === todoId);
  // Wraps around, so "Something else" always leads somewhere.
  const next = [...ranked.slice(position + 1), ...ranked.slice(0, Math.max(0, position))][0];

  function goHome() {
    setNote('');
    void leaveDetail(() => router.navigate('/(app)'));
  }

  if (!pending.data) {
    return (
      <Screen style={styles.content}>
        <LoadState
          loading={!pending.isError}
          title={pending.isError ? "Couldn't load your tasks" : 'Loading…'}
          onRetry={pending.isError ? () => { void pending.refetch(); } : undefined}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        {note ? <Text accessibilityLiveRegion="polite" style={styles.note}>{note}</Text> : null}
        <FocusTask
          key={todoId}
          todo={ranked[position]}
          next={next}
          onNext={(message) => {
            setNote(message);
            if (next) router.setParams({ todoId: next.id });
            else void leaveDetail(() => router.navigate('/(app)'));
          }}
          onLeave={goHome}
        />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

function FocusTask({ todo, next, onNext, onLeave }: {
  todo?: Todo;
  next?: Todo;
  onNext: (note: string) => void;
  onLeave: () => void;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const todayKey = useTodayKey(user?.timezone);
  const { completeTodo, reopenTodo, patchTodo } = useOfflineTodoOps(queryClient, user?.id ?? '');
  const completed = useQuery({ queryKey: ['todos', 'completed'], queryFn: ({ client }) => fetchTodos(client, 'completed') });
  const stopFor = useFocusStore((s) => s.stopFor);
  const titleRef = useRef<View>(null);
  const [done, setDone] = useState<Todo | null>(null);
  const [firstStep, setFirstStep] = useState('');

  // The task is the only thing on this screen, so it is the screen's title.
  useLayoutEffect(() => {
    navigation.setOptions(todo && !done ? {
      headerTitle: () => (
        <View ref={titleRef} collapsable={false}>
          <Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.3} style={styles.title}>{todo.title}</Text>
        </View>
      ),
      headerRight: () => <View style={styles.dates}><DateLabels todo={todo} /></View>,
    } : { headerTitle: undefined, headerRight: undefined });
  }, [done, navigation, todo]);

  if (done) {
    const doneToday = countDoneOn(completed.data ?? [], todayKey, user?.timezone);
    return (
      <View style={styles.finished}>
        <CheckCircle2 size={icon.xl} color={colors.success} strokeWidth={1.8} />
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.finishedTitle}>{done.title}</Text>
        <Text style={styles.muted}>{doneToday > 1 ? `Done. That's ${doneToday} today.` : 'Done. Nice work.'}</Text>
        {next ? <Button title={`Next: ${next.title}`} onPress={() => onNext('')} style={styles.wide} /> : null}
        <Button title="That's enough for now" variant="secondary" onPress={onLeave} style={styles.wide} />
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => {
            setDone(null);
            reopenTodo(done.id).catch(() => AppDialog.alert("Couldn't undo", 'Find the task in Done to reactivate it.'));
          }}
          style={styles.link}
        >
          <Text style={styles.linkText}>Undo</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!todo) {
    return (
      <View style={styles.finished}>
        <Text style={styles.finishedTitle}>{next ? 'This task is no longer on your list' : 'Nothing left to do'}</Text>
        {next ? <Button title={`Start with: ${next.title}`} onPress={() => onNext('')} style={styles.wide} /> : null}
        <Button title="Back to tasks" variant="secondary" onPress={onLeave} style={styles.wide} />
      </View>
    );
  }

  const steps = todo.steps ?? [];
  const nextStep = steps.findIndex((step) => !step.completed);

  function finish(finished: Todo) {
    stopFor(finished.id);
    setDone(finished);
    completeTodo(finished.id).catch(() => {
      setDone(null);
      AppDialog.alert("Couldn't complete task", 'Please try again.');
    });
    titleRef.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        celebrate({ x, y, width, height, content: <Text style={[styles.title, { width }]}>{finished.title}</Text> });
      }
    });
  }

  function change(patch: (current: Todo) => Partial<Pick<Todo, 'steps' | 'planned_at'>>) {
    patchTodo(todo!.id, patch).catch(() => AppDialog.alert("Couldn't save that change", 'Please try again.'));
  }

  function addFirstStep() {
    const name = firstStep.trim();
    if (!name) return;
    change((current) => ({ steps: [...(current.steps ?? []), { id: `local-${Date.now()}`, name, completed: false, position: 0 }] }));
    setFirstStep('');
  }

  return (
    <>
      <DetailPart order="first">
        {nextStep !== -1 ? (
          <TouchableOpacity
            accessibilityRole="checkbox"
            accessibilityState={{ checked: false }}
            accessibilityLabel={`Next step: ${steps[nextStep].name}`}
            onPress={() => change((current) => ({
              steps: current.steps?.map((step, index) => index === nextStep ? { ...step, completed: true } : step),
            }))}
            style={styles.step}
          >
            <CheckBox checked={false} />
            <Text style={styles.stepName}>{steps[nextStep].name}</Text>
            <Text style={styles.muted}>{nextStep + 1} of {steps.length}</Text>
          </TouchableOpacity>
        ) : steps.length > 0 ? (
          <Text style={[styles.muted, { color: colors.success }]}>All steps done. Ready to tick it off?</Text>
        ) : (
          <View style={styles.step}>
            <TextInput
              value={firstStep}
              onChangeText={setFirstStep}
              onSubmitEditing={addFirstStep}
              returnKeyType="done"
              accessibilityLabel="Smallest first step"
              placeholder="What's the smallest first step?"
              placeholderTextColor={colors.textMuted}
              style={styles.stepInput}
            />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add first step" accessibilityState={{ disabled: !firstStep.trim() }} disabled={!firstStep.trim()} onPress={addFirstStep} style={styles.stepAdd}>
              <Plus size={icon.md} color={firstStep.trim() ? colors.accent : colors.textDim} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>
        )}
      </DetailPart>

      <DetailPart order="second"><FocusTimer todo={todo} /></DetailPart>

      <DetailPart order="third"><Button title="Done" onPress={() => finish(todo)} /></DetailPart>
      <DetailPart order="fourth">
        <View style={styles.row}>
          {next ? (
            <Button
              size="sm"
              title="Something else"
              variant="secondary"
              onPress={() => { stopFor(todo.id); onNext(''); }}
              style={styles.half}
            />
          ) : null}
          <Button
            size="sm"
            title="Not today"
            variant="secondary"
            onPress={() => {
              stopFor(todo.id);
              change(() => ({ planned_at: doDateInDays(1, user?.timezone) }));
              onNext(`Moved "${todo.title}" to tomorrow.`);
            }}
            style={styles.half}
          />
        </View>
      </DetailPart>
      <DetailPart order="last">
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push(`/(app)/body-double/request?todoId=${todo.id}`)} style={styles.link}>
          <Users size={icon.sm} color={colors.accentLight} strokeWidth={2.2} />
          <Text style={styles.linkText}>Ask a friend to work alongside you</Text>
        </TouchableOpacity>
      </DetailPart>
    </>
  );
}

function FocusTimer({ todo }: { todo: Todo }) {
  const { session, start, extend, stop } = useFocusStore();
  const own = session?.todoId === todo.id ? session : undefined;
  const remaining = useRemaining(own?.endsAt);

  if (!own) {
    return (
      <View style={styles.timer}>
        <Text style={styles.muted}>Pick a short stretch.</Text>
        <View style={styles.row}>
          {[5, 15, 25].map((minutes) => (
            <TouchableOpacity
              key={minutes}
              accessibilityRole="button"
              accessibilityLabel={`Start ${minutes} minutes`}
              onPress={() => start(todo, minutes)}
              style={styles.minutes}
            >
              <Text style={styles.minutesValue}>{minutes}</Text>
              <Text style={styles.muted}>min</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.timer}>
      <View accessible accessibilityRole="timer" accessibilityLabel={remaining > 0 ? `${Math.ceil(remaining / 60_000)} minutes left` : "Time's up"} style={styles.ring}>
        <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
          <Circle cx={RING / 2} cy={RING / 2} r={RADIUS} stroke={colors.surfaceAlt} strokeWidth={10} fill="none" />
          <Circle
            cx={RING / 2}
            cy={RING / 2}
            r={RADIUS}
            stroke={colors.accent}
            strokeWidth={10}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - Math.min(1, remaining / (own.endsAt - own.startedAt)))}
            transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
            opacity={remaining > 0 ? 1 : 0}
          />
        </Svg>
        <Text style={styles.countdown}>{remaining > 0 ? formatCountdown(remaining) : "Time's up"}</Text>
      </View>
      <View style={styles.row}>
        <Button size="sm" title="+5 min" variant="secondary" onPress={() => extend(5)} style={styles.half} />
        <Button size="sm" title={remaining > 0 ? 'Stop' : 'Take a break'} variant="secondary" onPress={stop} style={styles.half} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, paddingTop: space.xs, gap: space.md },
  note: { color: colors.success, fontSize: font.label, fontWeight: '600' },
  title: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  dates: { alignItems: 'flex-end', gap: space.xs, marginLeft: space.md, marginRight: space.lg },
  muted: { color: colors.textMuted, fontSize: font.label, fontWeight: '600' },
  step: {
    minHeight: control.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  stepName: { flex: 1, minWidth: 0, color: colors.text, fontSize: font.title, fontWeight: '600', paddingVertical: space.md },
  stepInput: { flex: 1, minWidth: 0, minHeight: control.md, color: colors.text, fontSize: font.title, paddingVertical: 0 },
  stepAdd: { width: 44, height: 44, marginRight: -space.sm, alignItems: 'center', justifyContent: 'center' },
  timer: { alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  countdown: { color: colors.text, fontSize: font.hero, fontWeight: '800', fontVariant: ['tabular-nums'] },
  row: { width: '100%', flexDirection: 'row', gap: space.sm },
  half: { flex: 1 },
  minutes: {
    flex: 1,
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    ...tint(colors.accent),
  },
  minutesValue: { color: colors.accent, fontSize: font.display, fontWeight: '800' },
  link: { minHeight: control.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  linkText: { color: colors.accentLight, fontSize: font.body, fontWeight: '700' },
  finished: { alignItems: 'center', gap: space.md, paddingTop: space.xxl },
  finishedTitle: { color: colors.text, fontSize: font.display, fontWeight: '800', textAlign: 'center' },
  wide: { alignSelf: 'stretch' },
});
