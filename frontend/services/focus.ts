import type { Todo } from './todos.api';
import { dayOffset } from './todoDates';
import { sortTodoGroup } from './todoOrder';

/**
 * Orders pending tasks by what to start next, so the app can offer one answer
 * instead of a list to weigh up. A task planned for a later day goes last even
 * when it is due: that is what "Not today" means.
 */
export function rankForFocus(todos: Todo[], todayKey: string, timezone?: string): Todo[] {
  const bucket = (todo: Todo) => {
    const due = dayOffset(todo.deadline, todayKey, timezone) ?? Infinity;
    const planned = dayOffset(todo.planned_at, todayKey, timezone);
    if (planned !== null && planned > 0) return 4;
    if (due <= 0) return 0;
    if (planned !== null) return 1;
    return due === 1 ? 2 : 3;
  };
  return sortTodoGroup(todos.filter((todo) => todo.status === 'pending'))
    .sort((left, right) => bucket(left) - bucket(right) || left.priority.localeCompare(right.priority));
}

export function formatCountdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
