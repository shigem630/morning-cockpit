import { useState } from 'react';
import type { CompetitorNews as News } from '../types';
import { daysBetween, formatShort, type YMD } from '../lib/dates';
import SectionTitle from './SectionTitle';

interface Props {
  today: YMD;
  rows: News[];
  onSeen: (id: string, seen: boolean) => void;
}

/** 直近何日ぶんを出すか。週2回の調査なので2週間＝4回ぶん。 */
const WINDOW_DAYS = 14;

/** 直近2週間で、まだ見ていない件数（折りたたみの見出しに出す）。 */
export function countUnseen(rows: News[], today: YMD): number {
  return rows.filter((r) => daysBetween(r.date, today) <= WINDOW_DAYS && !r.seenAt).length;
}

/** 競合校の動き。まだ見ていないものを上に、新しい順。 */
export default function CompetitorNews({ today, rows, onSeen }: Props) {
  const [showSeen, setShowSeen] = useState(false);
  const recent = rows
    .filter((r) => daysBetween(r.date, today) <= WINDOW_DAYS)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const unseen = recent.filter((r) => !r.seenAt);
  const seen = recent.filter((r) => r.seenAt);
  const list = showSeen ? [...unseen, ...seen] : unseen;

  return (
    <div className="card">
      <SectionTitle icon="🔭" note="月・木に自動更新">競合の動き</SectionTitle>
      {list.length === 0 && (
        <p className="more" style={{ marginTop: 0 }}>
          {recent.length === 0 ? '直近2週間の新しい動きはありません。' : 'すべて見ました。'}
        </p>
      )}
      {list.map((r) => (
        <div className="item" key={r.id} style={r.seenAt ? { opacity: 0.6 } : undefined}>
          <div className="head">
            <span><b>{r.school}</b>：{r.summary}</span>
            <button className="linkish" onClick={() => onSeen(r.id, !r.seenAt)}>
              {r.seenAt ? '未読に戻す' : '見た'}
            </button>
          </div>
          {r.note && <p className="meta">梅光へ：{r.note}</p>}
          <p className="meta">
            {formatShort(r.date)}・<a href={r.url} target="_blank" rel="noopener noreferrer">出典</a>
          </p>
        </div>
      ))}
      {seen.length > 0 && (
        <p className="more">
          <button className="linkish" onClick={() => setShowSeen((v) => !v)}>
            {showSeen ? '見たものを隠す' : `見たもの（${seen.length}件）`}
          </button>
        </p>
      )}
    </div>
  );
}
