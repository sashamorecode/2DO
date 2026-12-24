import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { colors } from '../../constants/colors';
import { PRIORITIES } from '../../constants/priorities';
import { Todo } from '../../services/todos.api';
import { PriorityBadge } from './PriorityBadge';
import { DateLabels } from './DateLabels';
import { TagChip } from './TagChip';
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
      {!readOnly ? <CompletionButton color={PRIORITIES[todo.priority].color} disabled={completing || !onComplete} onComplete={handleComplete} accessibilityLabel={`Complete ${todo.title}`} /> : null}
      <TouchableOpacity
        style={[styles.content, readOnly && styles.contentReadOnly]}
        onPress={() => onPress?.(todo)}
        activeOpacity={0.85}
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
          {todo.is_private ? <Lock size={12} color={colors.textDim} strokeWidth={2.4} accessibilityLabel="Private" /> : null}
          {steps.length > 0 && (nextStep === -1 || !onCompleteStep) ? (
            <Text style={[styles.stepCount, nextStep === -1 && { color: colors.success }]}>
              {nextStep === -1 ? 'All steps done' : `${doneSteps}/${steps.length} steps`}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
      {onActionPress && actionTitle ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${actionTitle}: ${todo.title}`}
          accessibilityState={{ disabled: !!actionLoading, busy: !!actionLoading }}
          style={styles.actionChip}
          onPress={onActionPress}
          disabled={actionLoading}
          activeOpacity={0.85}
        >
          {actionLoading ? (
            <ActivityIndicator size="small" color={colors.text} />
          ) : (
            <Text style={styles.actionChipLabel}>{actionTitle}</Text>
          )}
        </TouchableOpacity>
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
        <View style={styles.stepBox} />
        <Text style={styles.stepName} numberOfLines={1}>{steps[nextStep].name}</Text>
        <Text style={styles.stepCount}>{doneSteps}/{steps.length}</Text>
      </TouchableOpacity>
    ) : null}
  </>);

  return (
    <View ref={cardRef} collapsable={false} style={styles.card}>
      {contents}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    marginBottom: 8,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  content: { flex: 1, minWidth: 0, minHeight: 50, justifyContent: 'center', gap: 4, paddingVertical: 8, paddingRight: 8 },
  contentReadOnly: { paddingLeft: 12 },
  title: { color: colors.text, fontSize: 16, lineHeight: 21, fontWeight: '600' },
  desc: { color: colors.textMuted, fontSize: 13 },
  meta: { flexDirection: 'row', columnGap: 10, rowGap: 4, alignItems: 'center', flexWrap: 'wrap' },
  nextStep: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginLeft: 44,
    paddingRight: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  stepBox: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.textDim,
  },
  stepName: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14 },
  stepCount: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  actionChip: {
    minHeight: 44,
    minWidth: 64,
    marginRight: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionChipLabel: { color: colors.text, fontSize: 13, fontWeight: '700' },
});
