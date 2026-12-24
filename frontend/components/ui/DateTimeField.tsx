import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { AppDialog, useDialogStore } from '../../services/appDialog';
import { Calendar as CalendarIcon, Clock as ClockIcon, X } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { control, font, icon, space } from '../../constants/layout';
import { Chip } from './Chip';

interface Props {
  label: string;
  disabled?: boolean;
  date: Date | null | undefined;
  hasTime: boolean;
  onDate: (d: Date) => void;
  onHasTime: (b: boolean) => void;
  // Leave out when a date is required, so no clear button is offered.
  onClear?: () => void;
}

export function DateTimeField({ label, disabled, date, hasTime, onDate, onHasTime, onClear }: Props) {
  const dialogId = useRef<number | null>(null);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  useEffect(() => {
    if (disabled && dialogId.current !== null) {
      AppDialog.dismiss(dialogId.current);
      dialogId.current = null;
    }
  }, [disabled]);
  useEffect(() => () => {
    if (dialogId.current !== null) AppDialog.dismiss(dialogId.current);
  }, []);
  const openPicker = (mode: 'date' | 'time') => {
    if (disabledRef.current) return;
    if (useDialogStore.getState().queue.some((request) => request.id === dialogId.current)) return;
    dialogId.current = AppDialog.dateTime(mode, date ?? new Date(), (picked) => {
      dialogId.current = null;
      if (disabledRef.current) return;
      onDate(picked);
      if (mode === 'time') onHasTime(true);
    });
  };

  function pickDay(daysAhead: number) {
    const day = new Date();
    day.setDate(day.getDate() + daysAhead);
    onDate(day);
  }

  const dateLabel = date?.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
  const timeLabel = date?.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.choices}>
        {!date ? (
          <>
            <Chip disabled={disabled} label="Today" accessibilityLabel={`${label}: today`} onPress={() => pickDay(0)} />
            <Chip disabled={disabled} label="Tomorrow" accessibilityLabel={`${label}: tomorrow`} onPress={() => pickDay(1)} />
            <Chip disabled={disabled} label="Pick…" accessibilityLabel={`${label}: pick a date`} onPress={() => openPicker('date')} />
          </>
        ) : (
          <>
            <Value
              Icon={CalendarIcon}
              text={dateLabel!}
              accessibilityLabel={`${label}: ${dateLabel}`}
              clearLabel={`Clear ${label.toLowerCase()}`}
              disabled={disabled}
              onPress={() => openPicker('date')}
              onClear={onClear}
            />
            {hasTime ? (
              <Value
                Icon={ClockIcon}
                text={timeLabel!}
                accessibilityLabel={`${label} time: ${timeLabel}`}
                clearLabel={`Clear ${label.toLowerCase()} time`}
                disabled={disabled}
                onPress={() => openPicker('time')}
                onClear={() => onHasTime(false)}
              />
            ) : (
              <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityLabel={`Add time to ${label.toLowerCase()}`} style={styles.value} onPress={() => openPicker('time')}>
                <Text style={styles.addTime}>+ Time</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>
    </View>
  );
}

function Value({ Icon, text, accessibilityLabel, clearLabel, disabled, onPress, onClear }: {
  Icon: typeof CalendarIcon;
  text: string;
  accessibilityLabel: string;
  clearLabel: string;
  disabled?: boolean;
  onPress: () => void;
  onClear?: () => void;
}) {
  return (
    <View style={styles.valueRow}>
      <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={styles.value} onPress={onPress}>
        <Icon size={icon.sm} color={colors.accentLight} strokeWidth={2.2} />
        <Text style={styles.valueText}>{text}</Text>
      </TouchableOpacity>
      {onClear ? (
        <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityLabel={clearLabel} style={styles.clear} onPress={onClear}>
          <X size={icon.sm} color={colors.textMuted} strokeWidth={2.2} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { minHeight: control.sm, flexDirection: 'row', alignItems: 'center', marginBottom: space.xs, gap: space.sm },
  label: { width: 72, color: colors.textMuted, fontSize: font.label, fontWeight: '600' },
  choices: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  valueRow: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center' },
  value: { flexShrink: 1, minHeight: control.sm, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  valueText: { flexShrink: 1, color: colors.text, fontSize: font.body, fontWeight: '600' },
  addTime: { color: colors.accentLight, fontSize: font.body, fontWeight: '600' },
  clear: { width: 36, minHeight: control.sm, alignItems: 'center', justifyContent: 'center' },
});
