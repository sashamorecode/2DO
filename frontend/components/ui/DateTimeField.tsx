import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { AppDialog, useDialogStore } from '../../services/appDialog';
import { Calendar as CalendarIcon, Clock as ClockIcon, X } from 'lucide-react-native';
import { colors } from '../../constants/colors';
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
              <Chip disabled={disabled} label="+ Time" accessibilityLabel={`Add time to ${label.toLowerCase()}`} onPress={() => openPicker('time')} />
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
    <View style={styles.value}>
      <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={[styles.valueMain, !onClear && { paddingRight: 12 }]} onPress={onPress}>
        <Icon size={14} color={colors.accentLight} strokeWidth={2.2} />
        <Text style={styles.valueText}>{text}</Text>
      </TouchableOpacity>
      {onClear ? (
        <TouchableOpacity disabled={disabled} accessibilityRole="button" accessibilityLabel={clearLabel} style={styles.clear} onPress={onClear}>
          <X size={14} color={colors.textMuted} strokeWidth={2.4} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  label: { width: 72, color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  choices: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  value: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    backgroundColor: colors.surface,
  },
  valueMain: { flexShrink: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 12, paddingRight: 2 },
  valueText: { flexShrink: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
  clear: { width: 36, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
});
