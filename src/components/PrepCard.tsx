// 会議・面談の準備。毎朝6:30に、自宅のMacでAIが下調べして書き込む
// （~/esthel-discord-bot/cockpit-prep.mjs と予定実行「cockpit-meeting-prep」）。
// 中身は Firestore（cockpit/main/prep/{日付}。本人のUIDしか読めない）に置く。
// リポジトリは公開なので、ここには表示の仕組みだけを書く。
import { useEffect, useState } from 'react';
import { doc, onSnapshot, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import type { YMD } from '../lib/dates';
import SectionTitle from './SectionTitle';

interface PrepItem { start: string | null; title: string; points: string[]; sources: string[] }
interface Prep { items: PrepItem[]; madeAt?: Timestamp }

function usePrep(date: YMD): Prep | null {
  const [p, setP] = useState<Prep | null>(null);
  useEffect(() => onSnapshot(
    doc(db, 'cockpit', 'main', 'prep', date),
    (snap) => setP((snap.data() as Prep | undefined) ?? null),
    () => setP(null),   // 読めなくても画面は止めない。カードを出さないだけ
  ), [date]);
  return p;
}

const hhmm = (d: Date) => new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(d);

/** 対人の予定がない日（＝書き込みがない、または0件）は何も出さない。 */
export default function PrepCard({ today }: { today: YMD }) {
  const p = usePrep(today);
  if (!p || !p.items?.length) return null;
  return (
    <div className="card prep">
      <SectionTitle note={`AIの下調べ${p.madeAt ? `（${hhmm(p.madeAt.toDate())}）` : ''}。最終確認はご自身で`}>
        会議・面談の準備
      </SectionTitle>
      {p.items.map((it, i) => (
        <div className="prep-item" key={i}>
          <p className="prep-head"><span className="t">{it.start ?? '終日'}</span>{it.title}</p>
          {it.points.length > 0
            ? <ul>{it.points.map((pt, j) => <li key={j}>{pt}</li>)}</ul>
            : <p className="sub prep-none">関係する記録は見つかりませんでした。</p>}
          {it.sources.length > 0 && <p className="prep-src">根拠：{it.sources.join('／')}</p>}
        </div>
      ))}
    </div>
  );
}
