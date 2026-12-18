import { daysBetween, formatLong, formatShort, type YMD } from '../lib/dates';
import type { Overlap, WeekReview } from '../lib/warnings';
import type { Task } from '../types';

/** 寝ている仕事は、多いと読まなくなるので上から5件だけ出す。 */
const SLEEP_VISIBLE = 5;

interface Props {
  today: YMD;
  overlaps: Overlap[];
  notFocused: Task[];
  sleeping: Task[];
}

/** ミスに事前に気づくための注意。何も無い日は何も出さない（毎日出ると読まなくなる）。
    同じ仕事を2回並べない：日付ごとにまとめ、「まだ最優先にしていない」は仕事の横の印にする。 */
export default function Warnings({ today, overlaps, notFocused, sleeping }: Props) {
  const nf = new Set(notFocused.map((t) => t.id));

  // 締め切りの重なりと、最優先にしていない仕事を、日付ごとに1つにまとめる。
  const byDate = new Map<YMD, Task[]>();
  const put = (d: YMD, t: Task) => {
    const list = byDate.get(d) ?? [];
    if (!list.some((x) => x.id === t.id)) list.push(t);
    byDate.set(d, list);
  };
  overlaps.forEach((o) => o.tasks.forEach((t) => put(o.date, t)));
  notFocused.forEach((t) => put(t.dueDate!, t));
  const dates = [...byDate.keys()].sort();

  if (!dates.length && !sleeping.length) return null;

  // 普段は1行だけ。押すと中身が開く（2026-12-17 先生の指摘「大きすぎる」）。
  const parts = [
    ...dates.map((d) => {
      const n = byDate.get(d)!.length;
      return `${formatShort(d)}期限 ${n}件${n >= 2 ? '（重なり）' : ''}`;
    }),
    ...(sleeping.length ? [`止まっている仕事 ${sleeping.length}件`] : []),
  ];

  return (
    <details className="card attn">
      <summary>
        <span className="attn-k">気をつけること</span>
        <span className="attn-sum">{parts.join('　・　')}</span>
      </summary>
      <div className="attn-body">

      {dates.map((d) => {
        const ts = byDate.get(d)!;
        const n = daysBetween(today, d);
        return (
          <div className="attn-group" key={d}>
            <p className="attn-date">
              {formatLong(d)}が期限
              <span className="attn-left">{n === 0 ? '本日' : `あと${n}日`}</span>
              {ts.length >= 2 && <span className="badge warn">{ts.length}件が重なっています</span>}
            </p>
            <ul>
              {ts.map((t) => (
                <li key={t.id}>
                  {t.title}
                  {nf.has(t.id) && <span className="attn-tag">まだ最優先にしていない</span>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {sleeping.length > 0 && (
        <div className="attn-group">
          <p className="attn-date">
            止まっている仕事
            <span className="attn-left">期限なしで30日以上</span>
          </p>
          <ul>
            {sleeping.slice(0, SLEEP_VISIBLE).map((t) => (
              <li key={t.id}>
                {t.title}
                <span className="attn-tag muted">入れてから{daysBetween(t.createdAt, today)}日</span>
              </li>
            ))}
          </ul>
          {sleeping.length > SLEEP_VISIBLE && (
            <p className="sub attn-more">ほかに{sleeping.length - SLEEP_VISIBLE}件</p>
          )}
        </div>
      )}
      </div>
    </details>
  );
}

/** 週の振り返り。その週の最後の出勤日から日曜まで出す。 */
export function WeekReviewCard({ r }: { r: WeekReview }) {
  return (
    // 普段は1行にたたむ（2026-12-19 先生の指摘「あまり使わない」）。押すと開く。
    <details className="card attn wr-fold">
      <summary>
        <span className="wr-k">今週の振り返り</span>
        <span className="attn-left">
          {formatShort(r.from)}〜{formatShort(r.to)}　終わった {r.done.length}件{r.carried.length > 0 && `・残っている ${r.carried.length}件`}
        </span>
      </summary>
      <div className="wr-body">
      <div className="wr-nums">
        <div><b className="wr-done">{r.done.length}</b><span>終わった</span></div>
        <div><b>{r.added}</b><span>新しく入れた</span></div>
        <div><b className={r.carried.length ? 'wr-carry' : undefined}>{r.carried.length}</b>
          <span>今週までの期限で残っている</span></div>
      </div>
      {r.carried.length > 0 && (
        <div className="attn-group">
          <p className="attn-date">来週に持ち越す仕事<span className="attn-left">期限を延ばすか、今日片づけるか</span></p>
          <ul>
            {r.carried.map((t) => (
              <li key={t.id}>{t.title}<span className="attn-tag muted">期限 {formatShort(t.dueDate!)}</span></li>
            ))}
          </ul>
        </div>
      )}
      </div>
    </details>
  );
}
