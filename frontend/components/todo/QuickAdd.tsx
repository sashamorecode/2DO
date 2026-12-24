import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { ListPlus, Plus } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { control, font, icon, radius, space } from '../../constants/layout';
import { PRIORITIES, PRIORITY_ORDER, Priority } from '../../constants/priorities';
import { Chip } from '../ui/Chip';

type Day = 'today' | 'tomorrow';
export interface QuickTask { title: string; priority: Priority; day: Day | null }

interface Props {
  defaultDay: Day | null;
  onAdd: (task: QuickTask) => void;
  /** Opens the full form; with a title typed, the task is saved first. */
  onDetails: (task: QuickTask | null) => void;
}

// One field, always on screen: a thought is saved before it can slip away, and
// the choices only show once there is something to choose for.
export function QuickAdd({ defaultDay, onAdd, onDetails }: Props) {
  const [title, setTitle] = useState('');
  const [focused, setFocused] = useState(false);
  const [priority, setPriority] = useState<Priority>('B');
  // Undefined until the user picks, so the default can follow the current tab.
  const [chosenDay, setChosenDay] = useState<Day | null>();
  const day = chosenDay === undefined ? defaultDay : chosenDay;
  const task = title.trim() ? { title: title.trim(), priority, day } : null;

  function clear() {
    setTitle('');
    setPriority('B');
    setChosenDay(undefined);
  }

  return (
    <View style={styles.wrap}>
      <View style={[styles.bar, focused && { borderColor: colors.accent }]}>
        <TextInput
          value={title}
          onChangeText={setTitle}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxLength={255}
          accessibilityLabel="Add a task"
          placeholder="Add a task…"
          placeholderTextColor={colors.textMuted}
          returnKeyType="done"
          blurOnSubmit={false}
          onSubmitEditing={() => { if (task) { onAdd(task); clear(); } }}
          // The bar itself shows focus, so the browser's inner outline is redundant.
          style={[styles.input, Platform.OS === 'web' && { outlineStyle: 'none' } as any]}
        />
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={task ? 'Add and open details' : 'New task with details'}
          onPress={() => { onDetails(task); clear(); }}
          style={styles.iconButton}
        >
          <ListPlus size={icon.md} color={colors.textMuted} strokeWidth={2.2} />
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Add task"
          accessibilityState={{ disabled: !task }}
          disabled={!task}
          onPress={() => { if (task) { onAdd(task); clear(); } }}
          style={[styles.iconButton, styles.addButton, !task && styles.addButtonIdle]}
        >
          <Plus size={icon.md} color={task ? colors.onAccent : colors.textDim} strokeWidth={2.2} />
        </TouchableOpacity>
      </View>
      {title ? (
        <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>
          {(['today', 'tomorrow'] as const).map((option) => (
            <Chip
              key={option}
              accessibilityRole="checkbox"
              accessibilityLabel={`Do it ${option}`}
              label={option === 'today' ? 'Today' : 'Tomorrow'}
              selected={day === option}
              onPress={() => setChosenDay(day === option ? null : option)}
            />
          ))}
          <View style={styles.divider} />
          {PRIORITY_ORDER.map((option) => (
            <Chip
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={PRIORITIES[option].label}
              label={PRIORITIES[option].short}
              color={PRIORITIES[option].color}
              selected={priority === option}
              onPress={() => setPriority(option)}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingLeft: space.md,
    paddingRight: space.xs,
  },
  input: { flex: 1, minWidth: 0, minHeight: control.md, color: colors.text, fontSize: font.title, paddingVertical: 0 },
  iconButton: { width: 44, height: 38, alignItems: 'center', justifyContent: 'center' },
  addButton: { backgroundColor: colors.accent, borderRadius: radius.sm },
  addButtonIdle: { backgroundColor: colors.surfaceAlt },
  choices: { alignItems: 'center', gap: space.xs, paddingVertical: space.xs },
  divider: { width: 1, height: 20, backgroundColor: colors.border, marginHorizontal: space.xxs },
});
