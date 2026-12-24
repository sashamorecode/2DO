import test from 'node:test';
import assert from 'node:assert/strict';
import { loadService } from './load-service.mjs';

const timezone = loadService('timezone', {});
const todoDates = loadService('todoDates', { './timezone': timezone });
const { rankForFocus, formatCountdown } = loadService('focus', {
  './todoDates': todoDates, './todoOrder': loadService('todoOrder', {}),
});
const zone = 'Europe/Berlin';
const today = '2026-10-27';
const task = (id, extra = {}) => ({
  id, priority: 'B', status: 'pending', planned_at: null, deadline: null, created_at: '2026-10-01T00:00:00Z', ...extra,
});

test('the suggestion is what is due, then planned, then important', () => {
  const ranked = rankForFocus([
    task('someday', { priority: 'C' }),
    task('important', { priority: 'A' }),
    task('due-tomorrow', { deadline: '2026-10-28T12:00:00Z' }),
    task('planned', { planned_at: '2026-10-27T08:00:00Z' }),
    task('late', { priority: 'C', deadline: '2026-10-25T12:00:00Z' }),
    task('done', { status: 'completed', deadline: '2026-10-25T12:00:00Z' }),
  ], today, zone);
  assert.deepEqual(ranked.map(t => t.id), ['late', 'planned', 'due-tomorrow', 'important', 'someday']);
});

test('a task put off until tomorrow stops being suggested, even when late', () => {
  const late = task('late', { deadline: '2026-10-25T12:00:00Z' });
  const other = task('other', { priority: 'C' });
  assert.equal(rankForFocus([late, other], today, zone)[0].id, 'late');
  const now = new Date('2026-10-27T22:30:00Z'); // 23:30 in Berlin
  const postponed = { ...late, planned_at: timezone.doDateInDays(1, zone, now) };
  assert.equal(postponed.planned_at, '2026-10-28T08:00:00.000Z');
  assert.equal(rankForFocus([postponed, other], today, zone)[0].id, 'other');
});

test('the countdown rounds up and stops at zero', () => {
  assert.equal(formatCountdown(15 * 60_000), '15:00');
  assert.equal(formatCountdown(61_000), '1:01');
  assert.equal(formatCountdown(200), '0:01');
  assert.equal(formatCountdown(-5000), '0:00');
});
