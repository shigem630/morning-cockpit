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
/** effect：その山場がどの「鍵の数字」に効くか（短い言葉）。無くてもよい。 */
interface Milestone { date: YMD; label: string; why: string; effect?: string }
/** 成果の道筋（2026-12-16）。ゴール → 分けた式 → 鍵の数字。数字は正本「1. 目的と考え方」から。 */
interface Goal { label: string; now: number; target: number; unit: string; nowNote?: string }
interface Lever { name: string; now: string; target: string; why: string; tag?: string }
interface Outcome { goals: Goal[]; formulas: string[]; levers: Lever[]; asOf?: string }
interface Pillar { tag: string; name: string; what: string }
export interface RoadmapMap {
  goal: string;
  target?: string;
  updated?: YMD;
  phases: Phase[];
  milestones: Milestone[];
  pillars?: Pillar[];
  rules?: string[];
  outcome?: Outcome;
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

/** 柱ごとの色。並び順で決める（データに色を書かない）。 */
const PILLAR_COLORS = 6;

const MONTHS_AHEAD = 3;
const monthKey = (d: YMD) => d.slice(0, 7);
function addMonths(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const monthLabel = (ym: string) => `${Number(ym.slice(5))}月`;

/** 全体図。見るだけの画面。文字を減らし、絵で分かるようにする（2026-12-16 作り直し）。
    ・上：ゴール
    ・時間の物差し：段階の帯・今日の線・山場の点（文字は年だけ）
    ・これからの3か月：月ごとの列に山場のカード。「何のため」は押したときだけ
    ・柱：色・名前・残り件数だけ。説明は押したときだけ */
export function RoadmapView(
  { today, tasks, onBack, data }: { today: YMD; tasks: Task[]; onBack: () => void; data?: RoadmapMap },
) {
  const live = useRoadmap();
  const m = data ?? live;   // data は確認用の見本を渡すときだけ使う
  const [open, setOpen] = useState<string | null>(null);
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
  const toggle = (k: string) => setOpen((v) => (v === k ? null : k));

  // 物差しの範囲：最初の段階の始まり〜最後の段階の終わり
  const start = m.phases[0]?.from ?? today;
  const end = m.phases[m.phases.length - 1]?.to ?? today;
  const span = Math.max(1, daysBetween(start, end));
  const at = (d: YMD) => `${Math.min(100, Math.max(0, (daysBetween(start, d) / span) * 100))}%`;
  const years: string[] = [];
  for (let y = Number(start.slice(0, 4)) + 1; y <= Number(end.slice(0, 4)); y++) years.push(String(y));

  // これからの3か月
  const firstMonth = monthKey(today);
  const months = Array.from({ length: MONTHS_AHEAD }, (_, i) => addMonths(firstMonth, i));
  const lastMonth = months[months.length - 1];
  const upcoming = ms.filter((x) => x.date >= today);
  const later = upcoming.filter((x) => monthKey(x.date) > lastMonth);
  const done = ms.filter((x) => x.date < today);
  const kaikaku = tasks.filter((t) => t.title.startsWith('【改革'));

  // 柱ごとの残り仕事。題名の【改革:タグ】で数える（roadmap-map.mjs が付けている印）。
  const byPillar = (tag: string) => {
    const ts = tasks.filter((t) => t.title.startsWith(`【改革:${tag}】`));
    const due = ts.map((t) => t.dueDate).filter((d): d is YMD => !!d).sort();
    return { n: ts.length, due: due[0] ?? null };
  };

  const o = m.outcome;
  const pct = (g: Goal) => `${Math.min(100, Math.round((g.now / Math.max(1, g.target)) * 100))}%`;

  return (
    <div className="rmv">
      <div className="card">
        <div className="rowbar">
          <SectionTitle note={m.updated ? `${formatShort(m.updated)} 更新` : undefined}>改革の地図</SectionTitle>
          <button onClick={onBack}>← もどる</button>
        </div>
        <p className="rmv-goal">{m.goal}</p>

        {o ? (
          <div className="rmv-path">
            <p className="rmv-step"><span>1</span>目指す数字（2028年4月の入学者）</p>
            <div className="rmv-goals">
              {o.goals.map((g) => (
                <div className="rmv-goalbox" key={g.label}>
                  <p className="rmv-goalbox-h">{g.label}</p>
                  <p className="rmv-goalbox-n">
                    <span className="now">{g.now}</span><span className="arrow">→</span>
                    <b>{g.target}</b><span className="unit">{g.unit}</span>
                  </p>
                  <div className="rmv-bar"><span style={{ width: pct(g) }} /></div>
                  <p className="rmv-goalbox-note">今 {g.now}{g.unit}{g.nowNote ? `（${g.nowNote}）` : ''}・あと{Math.max(0, g.target - g.now)}{g.unit}</p>
                </div>
              ))}
            </div>
            {o.formulas.length > 0 && (
              <>
                <p className="rmv-step"><span>2</span>分けると</p>
                <ul className="rmv-formulas">{o.formulas.map((f) => <li key={f}>{f}</li>)}</ul>
              </>
            )}
            <p className="rmv-step"><span>3</span>だから、この数字を動かす（鍵の数字）</p>
            <div className="rmv-levers">
              {o.levers.map((l, i) => {
                const c = l.tag ? byPillar(l.tag) : null;
                return (
                  <div className={`rmv-lever c${(i % PILLAR_COLORS) + 1}`} key={l.name}>
                    <p className="rmv-lever-name">{l.name}</p>
                    <p className="rmv-lever-n"><span className="now">今 {l.now}</span><span className="arrow">→</span><b>{l.target}</b></p>
                    <p className="rmv-lever-why">{l.why}</p>
                    {c && c.n > 0 && <p className="rmv-lever-tasks">関係する仕事 {c.n}件{c.due && `・次の期限 ${formatShort(c.due)}`}</p>}
                  </div>
                );
              })}
            </div>
            {o.asOf && <p className="sub rmv-asof">数字は {o.asOf} 時点（正本「1. 目的と考え方」より）。中間チェックで見直します。</p>}
          </div>
        ) : (m.target && <p className="rmv-target">{m.target}</p>)}
      </div>

      {/* これからの3か月 */}
      <div className="card">
        <SectionTitle note="カードを押すと「何のため」が出ます">これからの3か月</SectionTitle>
        <div className="rmv-months">
          {months.map((mo) => {
            const xs = upcoming.filter((x) => monthKey(x.date) === mo);
            const nTasks = kaikaku.filter((t) => t.dueDate && monthKey(t.dueDate) === mo).length;
            return (
              <div className="rmv-month" key={mo}>
                <p className="rmv-month-h">{monthLabel(mo)}{nTasks > 0 && <span className="sub">改革の仕事 {nTasks}件</span>}</p>
                {xs.length === 0 && <p className="sub rmv-empty">山場なし</p>}
                {xs.map((x) => {
                  const k = x.date + x.label;
                  const left = daysBetween(today, x.date);
                  return (
                    <button type="button" key={k} className={`rmv-ms${x === next ? ' next' : ''}`}
                      onClick={() => toggle(k)} aria-expanded={open === k}>
                      <span className="rmv-ms-date">{formatShort(x.date)}<span>{left === 0 ? '今日' : `あと${left}日`}</span></span>
                      <span className="rmv-ms-label">{x.label}</span>
                      {x.effect && <span className="rmv-effect">効く：{x.effect}</span>}
                      {open === k && <span className="rmv-ms-why">何のため：{x.why}</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
        {later.length > 0 && (
          <div className="rmv-later">
            <span className="sub">その先</span>
            {later.map((x) => (
              <button type="button" key={x.date + x.label} className="rmv-chip" onClick={() => toggle(x.date + x.label)}
                aria-expanded={open === x.date + x.label}>
                {formatShort(x.date)}{daysBetween(today, x.date) > 300 && `（${x.date.slice(0, 4)}年）`} {x.label}
                {open === x.date + x.label && <span className="rmv-ms-why">何のため：{x.why}</span>}
              </button>
            ))}
          </div>
        )}
        {done.length > 0 && (
          <details className="rmv-done">
            <summary>済んだ山場 {done.length}件</summary>
            <ul>{done.map((x) => <li key={x.date + x.label}>{formatShort(x.date)} {x.label}</li>)}</ul>
          </details>
        )}
      </div>

      <div className="card">
        <SectionTitle note="点は山場、縦線は今日">4年間の流れ</SectionTitle>
        <div className="rmv-ruler" aria-label="段階と山場の時間の物差し">
          <div className="rmv-track">
            {m.phases.map((p) => (
              <div key={p.from}
                className={`rmv-seg${p === phase ? ' cur' : ''}${p.to < today ? ' past' : ''}`}
                style={{ left: at(p.from), width: `calc(${at(p.to)} - ${at(p.from)})` }}
                title={`${ym(p.from)}〜${ym(p.to)} ${p.name}`} />
            ))}
            {ms.map((x) => (
              <span key={x.date + x.label} className={`rmv-dot${x.date < today ? ' past' : ''}${x === next ? ' next' : ''}`}
                style={{ left: at(x.date) }} title={`${formatShort(x.date)} ${x.label}`} />
            ))}
            <span className="rmv-today" style={{ left: at(today) }}><span>今日</span></span>
          </div>
          <div className="rmv-years">
            {years.map((y) => <span key={y} style={{ left: at(`${y}-01-01`) }}>{y}</span>)}
          </div>
          <div className="rmv-phase-names">
            {m.phases.map((p) => (
              <span key={p.from} className={p === phase ? 'cur' : p.to < today ? 'past' : undefined}>
                {p === phase && <b className="rmv-now">今</b>}{p.name}
              </span>
            ))}
          </div>
        </div>
      </div>

      {!o && m.pillars && m.pillars.length > 0 && (
        <div className="card">
          <SectionTitle note="数字は【改革:〇〇】の付いた残りの仕事。押すと説明">柱</SectionTitle>
          <div className="rmv-pillars">
            {m.pillars.map((p, i) => {
              const c = byPillar(p.tag);
              const k = 'p:' + p.tag;
              return (
                <button type="button" key={p.tag} className={`rmv-pillar c${(i % PILLAR_COLORS) + 1}`}
                  onClick={() => toggle(k)} aria-expanded={open === k}>
                  <span className="rmv-pillar-tag">{p.tag}</span>
                  <span className="rmv-pillar-n"><b>{c.n}</b>件</span>
                  <span className="rmv-pillar-due">{c.due ? `次の期限 ${formatShort(c.due)}` : '残りなし'}</span>
                  {open === k && <span className="rmv-pillar-what">{p.name}：{p.what}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {m.rules && m.rules.length > 0 && (
        <details className="card rmv-rules">
          <summary>進め方の決まり（{m.rules.length}つ）</summary>
          <ul>{m.rules.map((r) => <li key={r}>{r}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
