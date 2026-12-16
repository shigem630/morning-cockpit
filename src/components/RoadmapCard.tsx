// 改革の地図。学校改革ロードマップの「全体のどこにいるか」を毎朝目に入れるための札。
//
// 中身はコードに書かない。リポジトリが公開なので、学校の計画は Firestore
// （cockpit/main/meta/roadmap。本人のUIDしか読めない）に置き、ここは表示だけする。
// 更新は ~/esthel-discord-bot/roadmap-map.mjs で行う（Claude が中身を作る）。
//
// 2026-12-16：いつもの画面では1行（RoadmapStrip）にし、全体は #roadmap の画面
// （RoadmapView）で見る形にした。カードが場所を取りすぎていたため。
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { daysBetween, formatShort, type YMD } from '../lib/dates';
import type { Task } from '../types';
import SectionTitle from './SectionTitle';

const ym = (d: YMD) => { const [y, mo] = d.split('-').map(Number); return `${y}年${mo}月`; };

interface Phase { from: YMD; to: YMD; name: string; note?: string }
interface Milestone { date: YMD; label: string; why: string }
interface Pillar { tag: string; name: string; what: string }
export interface RoadmapMap {
  goal: string;
  target?: string;
  updated?: YMD;
  phases: Phase[];
  milestones: Milestone[];
  pillars?: Pillar[];
  rules?: string[];
}

function useRoadmap(): RoadmapMap | null {
  const [m, setM] = useState<RoadmapMap | null>(null);
  useEffect(() => onSnapshot(
    doc(db, 'cockpit', 'main', 'meta', 'roadmap'),
    (snap) => {
      const d = snap.data() as RoadmapMap | undefined;
      // 形が崩れていたら出さない（画面ごと止めない）
      setM(d && Array.isArray(d.phases) && Array.isArray(d.milestones) ? d : null);
    },
    () => setM(null),
  ), []);
  return m;
}

function where(m: RoadmapMap, today: YMD) {
  const phase = m.phases.find((p) => p.from <= today && today <= p.to) ?? null;
  const ahead = m.milestones
    .filter((x) => x.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  return { phase, next: ahead[0] ?? null };
}

/** いつもの画面のいちばん上に置く1行。押すと全体図へ。 */
export function RoadmapStrip({ today, onOpen, data }: { today: YMD; onOpen: () => void; data?: RoadmapMap }) {
  const live = useRoadmap();
  const m = data ?? live;   // data は確認用の見本を渡すときだけ使う
  if (!m) return null;
  const { phase, next } = where(m, today);
  const left = next ? daysBetween(today, next.date) : null;
  return (
    <button type="button" className="rm-strip" onClick={onOpen}>
      <span className="rm-strip-k">改革の地図</span>
      <span className="rm-strip-body">
        <span>今：<b>{phase ? phase.name : '期間外（地図を作り直す時期）'}</b></span>
        {next && (
          <span>次の山場：<b>{formatShort(next.date)} {next.label}</b>
            <span className="sub">（{left === 0 ? '今日' : `あと${left}日`}）</span></span>
        )}
      </span>
      <span className="rm-strip-go">全体図を見る →</span>
    </button>
  );
}

/** 全体図。見るだけの画面。 */
export function RoadmapView(
  { today, tasks, onBack, data }: { today: YMD; tasks: Task[]; onBack: () => void; data?: RoadmapMap },
) {
  const live = useRoadmap();
  const m = data ?? live;   // data は確認用の見本を渡すときだけ使う
  if (!m) {
    return (
      <div className="card">
        <div className="rowbar"><SectionTitle>改革の地図</SectionTitle><button onClick={onBack}>← もどる</button></div>
        <p className="empty">地図を読み込んでいます。出てこない場合は、地図がまだ入っていません。</p>
      </div>
    );
  }
  const { phase, next } = where(m, today);
  const ms = [...m.milestones].sort((a, b) => a.date.localeCompare(b.date));

  // 今の段階の中で、今日がどのあたりか（帯の上の印の位置）
  const pos = phase
    ? Math.min(1, Math.max(0, daysBetween(phase.from, today) / Math.max(1, daysBetween(phase.from, phase.to))))
    : 0;

  // 柱ごとの残り仕事。題名の【改革:タグ】で数える（roadmap-map.mjs が付けている印）。
  const byPillar = (tag: string) => {
    const ts = tasks.filter((t) => t.title.startsWith(`【改革:${tag}】`));
    const due = ts.map((t) => t.dueDate).filter((d): d is YMD => !!d).sort();
    return { n: ts.length, due: due[0] ?? null };
  };

  return (
    <div className="rmv">
      <div className="card">
        <div className="rowbar">
          <SectionTitle note={m.updated ? `${formatShort(m.updated)} 更新` : undefined}>改革の地図</SectionTitle>
          <button onClick={onBack}>← もどる</button>
        </div>
        <p className="rmv-goal">{m.goal}</p>
        {m.target && <p className="rmv-target">{m.target}</p>}

        {/* 段階の帯 */}
        <div className="rmv-phases" role="list">
          {m.phases.map((p) => {
            const cur = p === phase;
            const past = p.to < today;
            return (
              <div key={p.from} role="listitem"
                className={`rmv-phase${cur ? ' cur' : ''}${past ? ' past' : ''}`}>
                {cur && <span className="rmv-here" style={{ left: `${pos * 100}%` }}>今ここ</span>}
                <span className="rmv-phase-when">{ym(p.from)}〜{ym(p.to)}</span>
                <span className="rmv-phase-name">{p.name}</span>
                {p.note && <span className="rmv-phase-note">{p.note}</span>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="rmv-cols">
        {/* 山場の線 */}
        <div className="card">
          <SectionTitle note="済んだものは薄く表示">山場</SectionTitle>
          <ol className="rmv-line">
            {ms.map((x) => {
              const past = x.date < today;
              const isNext = x === next;
              const left = daysBetween(today, x.date);
              return (
                <li key={x.date + x.label} className={`${past ? 'past' : ''}${isNext ? ' next' : ''}`}>
                  <span className="rmv-date">{formatShort(x.date)}{x.date.slice(0, 4) !== today.slice(0, 4) && <span className="rmv-year">{x.date.slice(0, 4)}</span>}</span>
                  <div>
                    <p className="rmv-label">
                      {x.label}
                      {isNext && <span className="badge">次の山場・{left === 0 ? '今日' : `あと${left}日`}</span>}
                    </p>
                    <p className="rmv-why">何のため：{x.why}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div>
          {m.pillars && m.pillars.length > 0 && (
            <div className="card">
              <SectionTitle note="残りは【改革:〇〇】の付いた未完了の仕事">柱</SectionTitle>
              <div className="rmv-pillars">
                {m.pillars.map((p) => {
                  const c = byPillar(p.tag);
                  return (
                    <div className="rmv-pillar" key={p.tag}>
                      <p className="rmv-pillar-name"><span className="rmv-tag">{p.tag}</span>{p.name}</p>
                      <p className="rmv-pillar-what">{p.what}</p>
                      <p className="rmv-pillar-n">
                        {c.n > 0
                          ? <>残り<b>{c.n}</b>件{c.due && <span className="sub">・いちばん近い期限 {formatShort(c.due)}</span>}</>
                          : <span className="sub">残りの仕事はありません</span>}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {m.rules && m.rules.length > 0 && (
            <div className="card rmv-rules">
              <SectionTitle>進め方の決まり</SectionTitle>
              <ul>{m.rules.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
