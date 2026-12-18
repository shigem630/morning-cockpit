import { useState } from 'react';
import type { Stalled } from '../types';
import {
  addDays, businessDaysAfter, businessDaysBefore, dayCount, daysBetween, formatShort, isBusinessDay, type YMD,
} from '../lib/dates';
import SectionTitle from './SectionTitle';

interface Props {
  today: YMD;
  rows: Stalled[];
  masked: boolean;
  onNudge: (id: string) => void;
  onUnnudge: (id: string) => void;
  onResolve: (id: string, outcome: Stalled['outcome']) => void;
  onReopen: (id: string) => void;
  onAdd: (who: string, what: string, dueDate?: YMD) => void;
  onDue: (id: string, dueDate: YMD | null) => void;
  onEdit: (id: string, patch: { who: string; what: string; dueDate: YMD | null }) => void;
}

const VISIBLE = 3;
/** 赤の希少性を仕組みで守る。同時に赤くするのは最大3件。 */
const MAX_ALERT = 3;
/** 期限のある件は、期限の前営業日と、期限の翌営業日に声をかける（2026-12-19 先生と決定・その2）。
    その後も返事がなければ RENUDGE_DAYS ごと。夜の道具 stalled-open.mjs と同じ決まり。 */
const AFTER_DUE_DAYS = 1;
/** 一度声をかけたあと、次に声をかけるまで空ける営業日数（2026-12-19 2→5。繰り返し送るのはおかしい）。 */
const RENUDGE_DAYS = 5;

type Plan =
  | { kind: 'over'; days: number }          // 期限を過ぎている
  | { kind: 'now'; left: number }           // 今日、声をかける日
  | { kind: 'wait'; days: number }          // あと何日で声をかける日になるか
  | { kind: 'age'; days: number; wait: number };  // 期限なし。放置日数で見る。wait=催促まであと何日（0なら今日）

/** 期限なしの件は、頼んでからこの日数で声をかける日にする（2026-12-18 先生と決定）。
    声をかけたあとも、同じ日数をあけて次を出す。 */
const NO_DUE_NUDGE_DAYS = 7;

/** いつ声をかければよいかを1つに決める。画面はこの結果を出すだけにする。 */
function plan(r: Stalled, today: YMD): Plan {
  if (!r.dueDate) {
    const last = r.nudges.length ? [...r.nudges].sort().at(-1)! : r.requestedAt;
    const wait = Math.max(0, daysBetween(today, addDays(last, NO_DUE_NUDGE_DAYS)));
    return { kind: 'age', days: dayCount(r.requestedAt, today), wait };
  }

  const left = daysBetween(today, r.dueDate);
  const afterDue = businessDaysAfter(r.dueDate, AFTER_DUE_DAYS);
  const lastNudge = r.nudges.length ? [...r.nudges].sort().at(-1)! : null;
  const preDue = businessDaysBefore(r.dueDate, 1);
  // 前営業日 → 翌営業日 → 声をかけてから5営業日ごと
  const from = (!lastNudge || lastNudge < preDue) && left >= 0 ? preDue
    : !lastNudge || lastNudge < afterDue ? afterDue : businessDaysAfter(lastNudge, RENUDGE_DAYS);

  const n = daysBetween(today, from);
  if (n <= 0) return { kind: 'now', left };
  if (left < 0) return { kind: 'over', days: -left };
  return { kind: 'wait', days: n };
}

/** 今日、受信箱に声かけを出すか（2026-12-19）。土日・祝日は出さず、次の営業日に出す */
export function nudgeNow(r: Stalled, today: YMD): boolean {
  if (r.resolvedAt || !isBusinessDay(today)) return false;
  const p = plan(r, today);
  return p.kind === 'now' || (p.kind === 'age' && p.wait === 0);
}

/** 期限があるものが先。近い順。期限なしは、頼んでから長い順であとに続く。 */
function sortOpen(rows: Stalled[]): Stalled[] {
  return [...rows].sort((a, b) => {
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return a.requestedAt.localeCompare(b.requestedAt);
  });
}

export default function StalledList(p: Props) {
  const [expanded, setExpanded] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState('');
  const [what, setWhat] = useState('');
  const [newDue, setNewDue] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  // 行全体の編集（依頼先・依頼内容・期限）。期限だけの編集とは別に持つ。
  const [fixing, setFixing] = useState<string | null>(null);
  const [fWho, setFWho] = useState('');
  const [fWhat, setFWhat] = useState('');
  const [fDue, setFDue] = useState('');

  const open = sortOpen(p.rows.filter((r) => !r.resolvedAt));
  const closed = p.rows.filter((r) => r.resolvedAt)
    .sort((a, b) => (b.resolvedAt ?? '').localeCompare(a.resolvedAt ?? ''));

  const shown = expanded ? open : open.slice(0, VISIBLE);
  const hiddenCount = open.length - shown.length;

  let budget = MAX_ALERT;

  const submit = () => {
    if (!who.trim() || !what.trim()) return;
    p.onAdd(who.trim(), what.trim(), newDue || undefined);
    setWho(''); setWhat(''); setNewDue(''); setAdding(false);
  };

  /** 〆切の日付そのものを押したら直せる。リンクを1本減らし、行を詰める。 */
  const dueBtn = (r: Stalled) => (
    <button className="editdue"
      onClick={() => { setDraft(r.dueDate ?? ''); setEditing(r.id); }}>
      {formatShort(r.dueDate!)}
    </button>
  );

  const saveDue = (id: string) => {
    p.onDue(id, draft || null);
    setEditing(null); setDraft('');
  };

  const startFix = (r: Stalled) => {
    setEditing(null);
    setFWho(r.who); setFWhat(r.what); setFDue(r.dueDate ?? ''); setFixing(r.id);
  };
  const saveFix = (id: string) => {
    if (!fWho.trim() || !fWhat.trim()) return;
    p.onEdit(id, { who: fWho.trim(), what: fWhat.trim(), dueDate: fDue || null });
    setFixing(null);
  };

  return (
    <div className="card">
      <div className="rowbar">
        <SectionTitle icon="⏳" tone="warn">回答待ち</SectionTitle>
        <button className="ghost" onClick={() => setAdding((v) => !v)}>{adding ? 'キャンセル' : '＋ 追加'}</button>
      </div>

      {adding && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 14 }}>
          <label className="field">
            依頼先
            <input className="textin" style={{ width: 120 }} value={who}
              placeholder="田中先生" onChange={(e) => setWho(e.target.value)} />
          </label>
          <label className="field">
            依頼内容
            <input className="textin" style={{ width: 180 }} value={what}
              placeholder="次年度授業担当一覧" onChange={(e) => setWhat(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
          </label>
          <label className="field">
            期限
            <input className="textin" style={{ width: 150 }} type="date" value={newDue}
              onChange={(e) => setNewDue(e.target.value)} />
          </label>
          <button className="primary" onClick={submit}>追加</button>
        </div>
      )}

      {open.length === 0 && !adding && (
        <p className="empty">
          登録はありません。依頼した際は、Discordのエステルにご連絡ください。
        </p>
      )}

      {shown.map((r) => {
        const pl = plan(r, p.today);
        const wantsRed = pl.kind === 'over' || pl.kind === 'now' || (pl.kind === 'age' && pl.wait === 0);
        const red = wantsRed && budget > 0;
        if (red) budget--;
        const nudgedToday = r.nudges.includes(p.today);

        return (
          <div className="item stall" key={r.id}>
            {fixing === r.id ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <label className="field">
                  依頼先
                  <input className="textin" style={{ width: 120 }} value={fWho}
                    onChange={(e) => setFWho(e.target.value)} />
                </label>
                <label className="field">
                  依頼内容
                  <input className="textin" style={{ width: 260 }} value={fWhat} autoFocus
                    onChange={(e) => setFWhat(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') saveFix(r.id); }} />
                </label>
                <label className="field">
                  期限
                  <input className="textin" style={{ width: 150 }} type="date" value={fDue}
                    onChange={(e) => setFDue(e.target.value)} />
                </label>
                <button className="primary" onClick={() => saveFix(r.id)}>保存</button>
                <button className="linkish" onClick={() => setFixing(null)}>キャンセル</button>
              </div>
            ) : (<>
            <div className="head">
              <span className="title-1line" title={`${r.what}（クリックすると編集できます）`}
                style={{ cursor: 'pointer' }} onClick={() => startFix(r)}>{r.what}</span>
              <button
                aria-pressed={nudgedToday}
                title={nudgedToday ? 'もう一度クリックすると、本日の記録を取り消します' : undefined}
                onClick={() => (nudgedToday ? p.onUnnudge(r.id) : p.onNudge(r.id))}
              >
                {nudgedToday ? '本日 催促済み' : '催促'}
              </button>
            </div>

            {editing === r.id ? (
              <p className="meta">
                <input className="textin" style={{ width: 150 }} type="date" value={draft}
                  autoFocus onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveDue(r.id); }} />
                <button className="act ok" onClick={() => saveDue(r.id)}>設定</button>
                <button className="linkish" onClick={() => setEditing(null)}>キャンセル</button>
                {r.dueDate && (
                  <button className="linkish" onClick={() => { p.onDue(r.id, null); setEditing(null); }}>
                    期限を削除
                  </button>
                )}
              </p>
            ) : (
              <p className="meta">
                <span>
                  <span className={p.masked ? 'masked' : undefined}>{r.who}</span>
                  {'・'}
                  {pl.kind === 'over' && (
                    <span className={red ? 'd7' : 'd3'}>
                      期限 {dueBtn(r)}・{pl.days}日超過
                    </span>
                  )}
                  {pl.kind === 'now' && (
                    <span className="due-soon">
                      本日、催促（期限 {dueBtn(r)}・{pl.left < 0 ? `${-pl.left}日超過` : pl.left === 0 ? '本日' : `残り${pl.left}日`}）
                    </span>
                  )}
                  {pl.kind === 'wait' && (
                    <span className="due-far">
                      催促まで残り{pl.days}日（期限 {dueBtn(r)}）
                    </span>
                  )}
                  {pl.kind === 'age' && (
                    <>
                      {pl.wait === 0
                        ? <span className={red ? 'd7' : 'due-soon'}>本日、催促（頼んで{pl.days}日目）</span>
                        : <span className="due-far">{pl.days}日目・催促まで残り{pl.wait}日</span>}
                      {'・'}
                      <button className="editdue"
                        onClick={() => { setDraft(''); setEditing(r.id); }}>期限を設定</button>
                    </>
                  )}
                </span>
                {r.nudges.length > 0 && (
                  <span className="sub">{[...r.nudges].sort().map(formatShort).join('、')}に催促</span>
                )}
                <span className="exits-inline">
                  <button className="linkish" title="依頼先・依頼内容・期限を直します"
                    onClick={() => startFix(r)}>編集</button>
                  <span className="sub">／</span>
                  <button className="linkish" onClick={() => p.onResolve(r.id, 'done')}>回答あり</button>
                  <span className="sub">／</span>
                  <button className="linkish" onClick={() => p.onResolve(r.id, 'dropped')}>取り下げ</button>
                  {r.nudges.length >= 3 && (
                    <>
                      <span className="sub">／</span>
                      <button className="linkish" onClick={() => p.onResolve(r.id, 'selfDid')}>自分で対応</button>
                    </>
                  )}
                </span>
              </p>
            )}
            </>)}
          </div>
        );
      })}

      {hiddenCount > 0 || (expanded && open.length > VISIBLE) ? (
        <p className="more">
          {hiddenCount > 0 && <>他{hiddenCount}件 ・ </>}
          <button className="linkish" onClick={() => setExpanded((v) => !v)}>
            {expanded ? '折りたたむ' : 'すべて表示'}
          </button>
        </p>
      ) : null}

      {closed.length > 0 && (
        <p className="more">
          <button className="linkish" onClick={() => setShowDone((v) => !v)}>
            完了分（{closed.length}件）
          </button>
        </p>
      )}
      {showDone && closed.map((r) => (
        <div className="item" key={r.id}>
          <div className="head">
            <span className="sub">{r.what}・<span className={p.masked ? 'masked' : undefined}>{r.who}</span></span>
            <button className="linkish" onClick={() => p.onReopen(r.id)}>復元</button>
          </div>
        </div>
      ))}
    </div>
  );
}
