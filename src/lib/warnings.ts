import { addDays, daysBetween, type YMD } from './dates';
import type { DayLog, Task } from '../types';

/** 締め切りの重なりを見る範囲（今日から何日先まで）。 */
export const OVERLAP_WINDOW_DAYS = 14;
/** 「期限が近い」とみなす日数。 */
export const NEAR_DUE_DAYS = 3;
/** 「最近、最優先に選んだか」を見る日数（今日を含む）。 */
export const FOCUS_LOOKBACK_DAYS = 14;

export interface Overlap { date: YMD; tasks: Task[] }

/** 今日から2週間のうちに、同じ日に締め切りが2件以上あるもの。日付の早い順。 */
export function findOverlaps(open: Task[], today: YMD): Overlap[] {
  const until = addDays(today, OVERLAP_WINDOW_DAYS);
  const byDate = new Map<YMD, Task[]>();
  for (const t of open) {
    if (!t.dueDate || t.dueDate < today || t.dueDate > until) continue;
    byDate.set(t.dueDate, [...(byDate.get(t.dueDate) ?? []), t]);
  }
  return [...byDate.entries()]
    .filter(([, ts]) => ts.length >= 2)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, tasks]) => ({ date, tasks }));
}

/** 期限まで3日以内（今日を含む・超過は除く。超過はすでに赤で出ている）で、
    直近2週間に一度も最優先に選んでいない仕事。
    「手をつけていない」とは言い切れない（記録が無いだけかもしれない）ので、
    画面でも「最優先にしていない」と事実だけを書く。 */
export function findNotFocused(
  open: Task[], today: YMD, logs: Record<YMD, DayLog>, todayLog: DayLog,
): Task[] {
  const focused = new Set<string>();
  if (todayLog.focusTaskId) focused.add(todayLog.focusTaskId);
  for (let i = 0; i < FOCUS_LOOKBACK_DAYS; i++) {
    const id = logs[addDays(today, -i)]?.focusTaskId;
    if (id) focused.add(id);
  }
  return open
    .filter((t) => {
      if (!t.dueDate || focused.has(t.id)) return false;
      const n = daysBetween(today, t.dueDate);
      return n >= 0 && n <= NEAR_DUE_DAYS;
    })
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
}
