import { daysBetween } from '../lib/dates.js';

export const AREAS = ['Money', 'Home', 'Wellness', 'Work', 'Life'];

export const PACE_LABEL = {
  ahead: 'Ahead',
  onpace: 'On pace',
  behind: 'Behind',
  reached: 'Target hit',
  active: 'In progress',
  done: 'Done',
  planned: 'Planned',
};

// How far ahead or behind the straight line from start to target a goal
// may drift before it stops counting as "on pace".
const PACE_TOLERANCE = 0.03;

const clamp = (n) => Math.min(1, Math.max(0, n));

// Works out where a goal stands today. Progress is the share of the way
// from start_value to target_value (so paying a debt down to 0 works the
// same as saving up), and "expected" is the share of time elapsed.
export function evaluateGoal(goal, { today, netWorth = 0, balanceOf = () => null }) {
  let current = goal.current_value;
  if (goal.measure === 'money' && goal.source === 'networth') current = netWorth;
  if (goal.measure === 'money' && goal.source === 'account' && goal.account_id != null) {
    const balance = balanceOf(goal.account_id);
    if (balance !== null && balance !== undefined) current = balance;
  }

  const status = goal.done_on ? 'done' : goal.start_date > today ? 'planned' : 'active';
  const span = daysBetween(goal.start_date, goal.target_date);
  const expected = span > 0 ? clamp(daysBetween(goal.start_date, today) / span) : today >= goal.target_date ? 1 : 0;

  let progress = null;
  if (goal.measure !== 'none' && goal.target_value !== goal.start_value) {
    progress = clamp((current - goal.start_value) / (goal.target_value - goal.start_value));
  }

  let pace = status;
  if (status === 'active') {
    const late = today > goal.target_date;
    if (progress === null) pace = late ? 'behind' : 'active';
    else if (progress >= 1) pace = 'reached';
    else if (late) pace = 'behind';
    else {
      const diff = progress - expected;
      pace = diff > PACE_TOLERANCE ? 'ahead' : diff < -PACE_TOLERANCE ? 'behind' : 'onpace';
    }
  }
  if (status === 'done') progress = 1;

  const paydown = goal.target_value < goal.start_value;
  const expectedValue = Math.round(goal.start_value + expected * (goal.target_value - goal.start_value));
  const remaining = Math.max(0, paydown ? current - goal.target_value : goal.target_value - current);
  const daysLeft = daysBetween(today, goal.target_date);
  const perMonth =
    status === 'active' && progress !== null && progress < 1 && daysLeft > 0
      ? Math.round(remaining / Math.max(1, daysLeft / 30.44))
      : null;

  return {
    ...goal,
    current,
    status,
    progress,
    expected,
    pace,
    paydown,
    expectedValue,
    aheadBy: paydown ? expectedValue - current : current - expectedValue,
    remaining,
    daysLeft,
    perMonth,
  };
}

export function loadGoals(db, context) {
  const rows = db.prepare('SELECT * FROM goals ORDER BY target_date, id').all();
  return rows.map((g) => evaluateGoal(g, context));
}

// The standard areas plus any custom ones in use, custom ones sorted last.
export function areasFor(goals) {
  const custom = new Set(goals.map((g) => g.area).filter((a) => !AREAS.includes(a)));
  return [...AREAS, ...[...custom].sort()];
}
