import React, { useRef, useState } from 'react';
import { Animated, View, Text, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { colors } from '../../constants/colors';
import { control, font, icon, radius, space } from '../../constants/layout';
import { PRIORITIES } from '../../constants/priorities';
import { Todo } from '../../services/todos.api';
import { PriorityBadge } from './PriorityBadge';
import { DateLabels } from './DateLabels';
import { TagChip } from './TagChip';
import { Button } from '../ui/Button';
import { CheckBox } from '../ui/CheckBox';
import { CardLead, useExpandingCard } from '../ui/ContainerTransform';
import { CompletionButton } from '../completion/CompletionButton';
import { celebrate } from '../completion/Celebration';

interface Props {
  todo: Todo;
  onComplete?: (id: string) => void;
  onPress?: (todo: Todo) => void;
  readOnly?: boolean;
  actionTitle?: string;
  onActionPress?: () => void;
  actionLoading?: boolean;
  dragHandle?: React.ReactNode;
  // Boards grouped by importance already say it in the section title.
  showPriority?: boolean;
  onCompleteStep?: (todo: Todo, index: number) => void;
}

export function TodoCard({
  todo,
  onComplete,
  onPress,
  readOnly,
  actionTitle,
  onActionPress,
  actionLoading,
  dragHandle,
  showPriority,
  onCompleteStep,
}: Props) {
  const cardRef = useRef<View>(null);
  const completingRef = useRef(false);
  const [completing, setCompleting] = useState(false);
  const reducedMotion = useReducedMotion();
  const steps = todo.steps ?? [];
  const doneSteps = steps.filter((step) => step.completed).length;
  const nextStep = steps.findIndex((step) => !step.completed);

  function handleComplete() {
    if (!onComplete || completingRef.current) return;
    completingRef.current = true;
    setCompleting(true);
    if (reducedMotion) {
      onComplete(todo.id);
      return;
    }
    let submitted = false;
    // Measuring is best-effort. Saving must still happen if native layout never replies.
    const submit = () => {
      if (submitted) return;
      submitted = true;
      clearTimeout(fallback);
      onComplete(todo.id);
    };
    const fallback = setTimeout(submit, 150);
    try {
      cardRef.current?.measureInWindow((x, y, width, height) => {
        if (submitted) return;
        try {
          if (width > 0 && height > 0) {
            celebrate({ x, y, width, height, content: (
              <View style={[styles.card, { marginBottom: 0, width, height }]}>{contents}</View>
            ) });
          }
        } catch {
          // Decorative failures must not prevent the local-first save.
        }
        submit();
      });
    } catch {
      submit();
    }
  }

  const contents = (<>
    <View style={styles.row}>
      {!readOnly ? <CardLead><CompletionButton color={PRIORITIES[todo.priority].color} disabled={completing || !onComplete} onComplete={handleComplete} accessibilityLabel={`Complete ${todo.title}`} /></CardLead> : null}
      <Pressable
        style={[styles.content, readOnly && styles.contentReadOnly]}
        onPress={() => expand(() => onPress?.(todo))}
        onPressIn={() => pressHandlers.onPressIn()}
        onPressOut={() => pressHandlers.onPressOut()}
        // Long enough that starting a scroll on a card does not press it.
        unstable_pressDelay={60}
        disabled={!onPress || completing}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityHint={onPress ? 'Opens task details' : undefined}
        accessibilityState={{ disabled: completing }}
      >
        <Text style={styles.title} numberOfLines={2}>{todo.title}</Text>
        {todo.description && nextStep === -1 ? (
          <Text style={styles.desc} numberOfLines={1}>{todo.description}</Text>
        ) : null}
        <View style={styles.meta}>
          {showPriority ? <PriorityBadge priority={todo.priority} /> : null}
          <DateLabels todo={todo} />
          {todo.tags.map((tag) => <TagChip key={tag.id} tag={tag} />)}
          {todo.is_private ? <Lock size={icon.xs} color={colors.textDim} strokeWidth={2.5} accessibilityLabel="Private" /> : null}
          {steps.length > 0 && (nextStep === -1 || !onCompleteStep) ? (
            <Text style={[styles.stepCount, nextStep === -1 && { color: colors.success }]}>
              {nextStep === -1 ? 'All steps done' : `${doneSteps}/${steps.length} steps`}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {onActionPress && actionTitle ? (
        <Button
          size="sm"
          variant="secondary"
          title={actionTitle}
          accessibilityLabel={`${actionTitle}: ${todo.title}`}
          onPress={onActionPress}
          loading={actionLoading}
          style={styles.action}
        />
      ) : null}
      {dragHandle}
    </View>
    {onCompleteStep && nextStep !== -1 ? (
      <TouchableOpacity
        accessibilityRole="checkbox"
        accessibilityState={{ checked: false, disabled: completing }}
        accessibilityLabel={`Next step: ${steps[nextStep].name}`}
        disabled={completing}
        onPress={() => onCompleteStep(todo, nextStep)}
        style={styles.nextStep}
        activeOpacity={0.7}
      >
        <CheckBox checked={false} />
        <Text style={styles.stepName} numberOfLines={1}>{steps[nextStep].name}</Text>
        <Text style={styles.stepCount}>{doneSteps}/{steps.length}</Text>
      </TouchableOpacity>
    ) : null}
  </>);

  const { expand, pressHandlers, pressStyle } = useExpandingCard({
    id: todo.id, view: cardRef, cardStyle: styles.card, children: contents,
    detail: readOnly ? 'todo/friend/[id]' : 'todo/[id]', params: { id: todo.id },
  });

  return (
    <Animated.View ref={cardRef} collapsable={false} style={[styles.card, pressStyle]}>
      {contents}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    marginBottom: space.sm,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  content: { flex: 1, minWidth: 0, minHeight: control.md, justifyContent: 'center', gap: space.xs, paddingVertical: space.sm, paddingRight: space.sm },
  contentReadOnly: { paddingLeft: space.md },
  title: { color: colors.text, fontSize: font.title, lineHeight: 21, fontWeight: '600' },
  desc: { color: colors.textMuted, fontSize: font.label },
  meta: { flexDirection: 'row', columnGap: space.sm, rowGap: space.xs, alignItems: 'center', flexWrap: 'wrap' },
  nextStep: {
    minHeight: control.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginLeft: control.sm,
    paddingRight: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  stepName: { flex: 1, minWidth: 0, color: colors.text, fontSize: font.body },
  action: { minWidth: 72, marginRight: space.sm },
  stepCount: { color: colors.textMuted, fontSize: font.caption, fontWeight: '700' },
});
