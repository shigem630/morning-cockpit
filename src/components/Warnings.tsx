import { daysBetween, formatLong, type YMD } from '../lib/dates';
import type { Overlap } from '../lib/warnings';
import type { Task } from '../types';

/** ミスに事前に気づくための注意。何も無い日は何も出さない（毎日出ると読まなくなる）。 */
export default function Warnings(
  { today, overlaps, notFocused }: { today: YMD; overlaps: Overlap[]; notFocused: Task[] },
) {
  if (!overlaps.length && !notFocused.length) return null;
  return (
    <div className="banner warn warnings">
      <div>
        {overlaps.map((o) => (
          <p key={o.date}>
            <b>締め切りの重なり</b>　{formatLong(o.date)}に{o.tasks.length}件：
            {o.tasks.map((t) => t.title).join('／')}
          </p>
        ))}
        {notFocused.length > 0 && (
          <p>
            <b>期限が近いのに、まだ最優先にしていない</b>
            {notFocused.map((t) => {
              const n = daysBetween(today, t.dueDate!);
              return `${t.title}（${n === 0 ? '本日まで' : `残り${n}日`}）`;
            }).join('／')}
          </p>
        )}
      </div>
    </div>
  );
}
