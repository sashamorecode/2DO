import type { Todo } from './todos.api';
import { formatDateTimeInTimeZone, getEffectiveTimeZone, hasMeaningfulTodoTime } from './timezone';

export function getDayKeyInTimeZone(value: string | Date, timezone?: string): string | null {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: getEffectiveTimeZone(timezone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Whole calendar days from `todayKey` to the date; negative once it has passed. */
export function dayOffset(value: string | null, todayKey: string, timezone?: string): number | null {
  const key = value ? getDayKeyInTimeZone(value, timezone) : null;
  return key === null ? null : Math.round((Date.parse(key) - Date.parse(todayKey)) / 86_400_000);
}

// Slipped tasks stay in Today: a list that quietly drops what was missed
// leaves the user to remember it, which is the job of the app.
export function isTodoForToday(todo: Todo, todayKey: string, timezone?: string): boolean {
  return todo.status === 'pending' && [todo.planned_at, todo.deadline].some((date) => {
    const offset = dayOffset(date, todayKey, timezone);
    return offset !== null && offset <= 0;
  });
}

export function countDoneOn(todos: Todo[], dayKey: string, timezone?: string): number {
  return todos.filter((todo) => todo.completed_at && getDayKeyInTimeZone(todo.completed_at, timezone) === dayKey).length;
}

export interface TodoDateLabel {
  kind: 'do' | 'due';
  text: string;
  tone: 'late' | 'today' | 'upcoming';
}

/** Short calendar-day wording; "due in about 14 hours" is hard to act on. */
export function describeTodoDates(todo: Todo, timezone?: string, now = new Date()): TodoDateLabel[] {
  const todayKey = getDayKeyInTimeZone(now, timezone)!;
  const due = dayOffset(todo.deadline, todayKey, timezone);
  const planned = dayOffset(todo.planned_at, todayKey, timezone);
  const labels: TodoDateLabel[] = [];
  const late = due !== null && new Date(todo.deadline!) < now;
  const plannedTime = hasMeaningfulTodoTime(todo.planned_at, 'morning', timezone);

  if (planned !== null && !late && (planned !== due || plannedTime)) {
    labels.push(planned < 0
      ? { kind: 'do', tone: 'today', text: planned === -1 ? 'Planned yesterday' : `Planned ${-planned} days ago` }
      : { kind: 'do', tone: planned === 0 ? 'today' : 'upcoming', text: `Do ${describeDay(todo.planned_at!, planned, plannedTime, timezone)}` });
  }
  if (due !== null) {
    const dueTime = hasMeaningfulTodoTime(todo.deadline, 'end', timezone);
    if (!late) {
      labels.push({ kind: 'due', tone: due === 0 ? 'today' : 'upcoming', text: `Due ${describeDay(todo.deadline!, due, dueTime, timezone)}` });
    } else {
      labels.push({ kind: 'due', tone: 'late', text: due === 0
        ? `Was due ${formatDateTimeInTimeZone(todo.deadline!, timezone, { hour: 'numeric', minute: '2-digit' })}`
        : due === -1 ? '1 day late' : `${-due} days late` });
    }
  }
  return labels;
}

function describeDay(iso: string, offset: number, withTime: boolean, timezone?: string): string {
  const day = offset === 0 ? 'today'
    : offset === 1 ? 'tomorrow'
    : formatDateTimeInTimeZone(iso, timezone, offset < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' });
  return withTime ? `${day} ${formatDateTimeInTimeZone(iso, timezone, { hour: 'numeric', minute: '2-digit' })}` : day;
}
