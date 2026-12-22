import { useState } from 'react';
import type { InboxDecision, InboxGroup, InboxItem, MailMeta } from '../types';
import { addDays, daysBetween, firstBusinessDayOnOrAfter, formatLong, formatShort, weekdayIndex, type YMD } from '../lib/dates';

interface Props {
  today: YMD;
  rows: InboxItem[];
  meta: MailMeta | null;
  masked: boolean;
  /** 今日が声かけの日の回答待ち（土日・まだ早いものは入らない） */
  nudgeIds: Set<string>;
  onDecide: (item: InboxItem, d: InboxDecision, who?: string, until?: YMD) => void;
  onUndo: (item: InboxItem) => void;
}

/** 並び順・見出し・アイコン。分け方は 2026-12-18 に先生と決めたもの。
    見た目は 2026-12-18 に「見づらい」との声で、文言を減らしアイコンを付けた */
const GROUPS: { key: InboxGroup; icon: string; label: string }[] = [
  { key: 'nudge', icon: '📣', label: '今日の声かけ' },
  { key: 'resolved', icon: '📬', label: '返事が来たかも' },
  { key: 'top', icon: '🔥', label: '最優先' },
  { key: 'promise', icon: '🤝', label: '自分の約束' },
  { key: 'waiting', icon: '⏳', label: '返事待ち' },
  { key: 'delegated', icon: '👥', label: '任せた仕事' },
  { key: 'quick', icon: '⚡', label: 'すぐ済む' },
  { key: 'roadmap', icon: '🗺️', label: 'ロードマップとのずれ' },
  { key: 'improve', icon: '🔧', label: '仕組みと文章の改善案' },
  { key: 'cleanup', icon: '🗑️', label: '古い録音' },
];
/** ボタンは欄ごとに最小限（2026-12-18 先生の声「返事待ちは4択に分けられない」「ボタンを減らして」）。
    先生のボール（最優先・約束・すぐ済む）→「やることへ」、相手のボール（返事待ち・任せた）→「見張る」。
    AIの下書きボタンは、AIにできることがある件にだけ出す。自分の件でないものは「私の仕事ではない」「載せなくていい」で閉じる。 */
const MINE: InboxGroup[] = ['top', 'promise', 'quick'];
function mainAction(g: InboxGroup): { key: InboxDecision; label: string } {
  return MINE.includes(g)
    ? { key: 'self', label: '✅ やることへ' }
    : { key: 'delegate', label: '👀 返事待ちで見張る' };
}
const DECIDED_LABEL: Record<InboxDecision, string> = {
  self: '✅ やることへ', delegate: '👀 返事待ちへ', ai: '🤖 AIへ', drop: '✕ 不要',
  resolve: '✅ 済み', nudged: '📣 声をかけた', apply: '🗺️ ロードマップに合わせた', link: '🔗 結びつけた', adopt: '🔧 採用',
  snooze: '⏸️ 保留', cancel: '🛑 やめた', notmine: '🙅 私の仕事ではない', trash: '🗑️ ゴミ箱へ（今夜）', keep: '📌 残す',
};

/** ロードマップとのずれの種類ごとのボタン（2026-12-18）。ロードマップを正とする */
function roadmapButtons(r: InboxItem): { key: InboxDecision; label: string }[] {
  switch (r.roadmapKind) {
    case 'missing': {
      const mine = (r.who ?? '').startsWith('重村');
      const b: { key: InboxDecision; label: string }[] = [];
      if (r.matchId) b.push({ key: 'link', label: `🔗 すでにある「${r.matchTitle ?? ''}」と同じ` });
      b.push(mine ? { key: 'self', label: '✅ やることへ' } : { key: 'delegate', label: '👀 返事待ちで見張る' });
      return b;
    }
    case 'markDone': return [{ key: 'ai', label: '📝 ロードマップに完了と書く' }];
    case 'dueDiff': return [{ key: 'apply', label: '📅 期日をロードマップに合わせる' }];
    case 'stillOpen': return [{ key: 'apply', label: '🗑️ 司令塔から外す' }];
    default: return [];
  }
}

/** 保留の戻り日：次の営業日と、来週はじめ（2026-12-19） */
function snoozeDays(today: YMD): { next: YMD; week: YMD } {
  const next = firstBusinessDayOnOrAfter(addDays(today, 1));
  const toMon = (8 - weekdayIndex(today)) % 7 || 7;
  let week = firstBusinessDayOnOrAfter(addDays(today, toMon));
  if (week === next) week = firstBusinessDayOnOrAfter(addDays(today, toMon + 7));
  return { next, week };
}

/** 書き出しが止まったとみなす時間。職場PCは毎晩書き出す想定 */
const EXPORT_STALE_H = 12;
/** 夜の仕分けが止まったとみなす時間 */
const NIGHT_STALE_H = 26;

const hoursSince = (iso?: string) => (iso ? (Date.now() - new Date(iso).getTime()) / 3600000 : Infinity);
const stamp = (iso?: string) => (iso
  ? new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso))
  : '—');

/** 期限の札。近いほど目立たせる */
function DuePill({ today, due }: { today: YMD; due?: YMD }) {
  if (!due) return null;
  const n = daysBetween(today, due);
  const cls = n <= 0 ? 'ib-pill hot' : n <= 3 ? 'ib-pill warm' : 'ib-pill';
  const text = n < 0 ? `${-n}日超過` : n === 0 ? '今日まで' : n <= 7 ? `あと${n}日` : formatShort(due);
  return <span className={cls}>📅 {text}</span>;
}

/** 受信箱に3日以上残っている件に「〇日前から」（2026-12-19 抜け漏れ防止） */
function AgePill({ today, since }: { today: YMD; since?: YMD }) {
  if (!since) return null;
  const n = daysBetween(since, today);
  if (n < 3) return null;
  return <span className="ib-pill age">⏱ {n}日前から</span>;
}

/** 止まっていることに気づけるように。止まっていなければ小さな時刻だけ */
export function MailFreshness({ meta }: { meta: MailMeta | null }) {
  if (!meta) return <span className="ib-stamp">まだ動いていません</span>;
  const ex = hoursSince(meta.exportedAt);
  const nr = hoursSince(meta.nightRunAt);
  const warns: string[] = [];
  if (ex > EXPORT_STALE_H) warns.push(`⚠️ 職場PCのメール書き出しが${Math.floor(ex)}時間止まっています（最後 ${stamp(meta.exportedAt)}）`);
  if (nr > NIGHT_STALE_H) warns.push(`⚠️ 夜の仕分けが${Math.floor(nr)}時間動いていません（Mac mini を確認）`);
  if (warns.length) {
    return <div className="banner warn ib-warn"><div>{warns.map((w) => <div key={w}>{w}</div>)}</div></div>;
  }
  return (
    <span className="ib-stamp" title={meta.dropped ? `不要な${meta.dropped}通はプログラムが除外` : undefined}>
      🕑 {stamp(meta.exportedAt)}
    </span>
  );
}

export function countUndecided(rows: InboxItem[]) {
  return rows.filter((r) => !r.decision).length;
}

export default function InboxBox({ today, rows, meta, masked, nudgeIds, onDecide, onUndo }: Props) {
  const [showDecided, setShowDecided] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // 「👥 人に頼む」で名前を入れている件（2026-12-18 先生の声「人にお願いするものもある」）
  const [askWho, setAskWho] = useState<string | null>(null);
  const [whoText, setWhoText] = useState('');
  const [snoozeAt, setSnoozeAt] = useState<string | null>(null);
  const [showSnoozed, setShowSnoozed] = useState(false);
  const days = snoozeDays(today);
  // 保留は戻り日が来たら、また決める件に戻る
  const isOpen = (r: InboxItem) => !r.decision || (r.decision === 'snooze' && (r.snoozeUntil ?? '') <= today);
  const snoozed = rows.filter((r) => r.decision === 'snooze' && (r.snoozeUntil ?? '') > today)
    .sort((a, b) => (a.snoozeUntil ?? '').localeCompare(b.snoozeUntil ?? ''));
  // 声かけは、今日が声かけの日のものだけ（土日・期限まで間があるものは出さない）。同じ相手の件は新しい1枚だけ
  const nudgeSeen = new Set<string>();
  const open = rows.filter(isOpen)
    .filter((r) => r.group !== 'nudge' || (!!r.targetStalledId && nudgeIds.has(r.targetStalledId)))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .filter((r) => {
      if (r.group !== 'nudge') return true;
      if (nudgeSeen.has(r.targetStalledId!)) return false;
      nudgeSeen.add(r.targetStalledId!);
      return true;
    });
  // 「AIへ」は下書きを見るまで残す
  // ロードマップに完了と書く（decision=ai）は夜にプログラムが書くだけなので、下書き待ちには並べない
  const aiWaiting = rows.filter((r) => r.decision === 'ai' && r.group !== 'roadmap');
  const decided = rows
    .filter((r) => r.decision && r.decision !== 'snooze' && !aiWaiting.includes(r))
    .sort((a, b) => ((a.decidedAt ?? '') < (b.decidedAt ?? '') ? 1 : -1))
    .slice(0, 20);

  const copy = async (r: InboxItem) => {
    if (!r.draft) return;
    await navigator.clipboard.writeText(r.draft);
    setCopied(r.id);
    setTimeout(() => setCopied(null), 1500);
  };

  const stale = meta && (hoursSince(meta.exportedAt) > EXPORT_STALE_H || hoursSince(meta.nightRunAt) > NIGHT_STALE_H);

  return (
    <div className="card inbox">
      <div className="ib-top">
        <h3 className="ib-title"><span className="sec-ic t-accent" aria-hidden="true">📥</span>判断の受信箱{open.length > 0 && <span className="sec-n">{open.length}</span>}</h3>
        {!stale && <MailFreshness meta={meta} />}
      </div>
      {stale && <MailFreshness meta={meta} />}

      {open.length === 0 && aiWaiting.length === 0 && (
        <p className="ib-empty">🎉 決めることはありません</p>
      )}

      {GROUPS.map((g) => {
        const list = open
          .filter((r) => r.group === g.key)
          .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
        if (list.length === 0) return null;
        return (
          <section key={g.key} className={`ib-group g-${g.key}`}>
            <h4 className="ib-h"><span className="ib-icon">{g.icon}</span>{g.label}<span className="ib-n">{list.length}</span></h4>
            {list.map((r) => {
              // 最優先はいつも詳しく。ほかは題名を押したときだけ
              const detail = g.key === 'top' || g.key === 'improve' || openId === r.id;
              return (
                <div className="ib-item" key={r.id}>
                  <button className="ib-row" onClick={() => setOpenId(openId === r.id ? null : r.id)}
                    aria-expanded={detail}>
                    <span className="ib-what">{r.title}</span>
                    <AgePill today={today} since={r.createdAt} />
                    <DuePill today={today} due={r.dueDate} />
                  </button>
                  {(r.who || r.meeting || r.teamsChat) && (
                    <div className="ib-who">
                      {r.who && <>👤 <span className={masked ? 'masked' : undefined}>{r.who}</span></>}
                      {r.who && r.meeting && '　'}
                      {r.meeting && <>🎙 {r.meeting}（{formatShort(r.mailDate)}）</>}
                      {r.teamsChat && <>{r.who && '　'}💬 Teams<span className={masked ? 'masked' : undefined}>「{r.teamsChat}」</span>（{formatShort(r.mailDate)}）</>}
                    </div>
                  )}
                  {detail && (
                    <div className="ib-detail">
                      <div>➡️ {r.next}</div>
                      {r.aiCan && <div className="ib-ai">🤖 {r.aiCan}</div>}
                    </div>
                  )}
                  {r.doneHint && <div className="ib-hint">🔎 済んだかも：{r.doneHint}</div>}
                  {r.context && <div className="ib-who">{g.key === 'improve' ? '📊' : '📖'} {r.context}</div>}
                  {r.draft && g.key === 'nudge' && (openId === r.id
                    ? <pre className="inbox-draft">{r.draft}</pre>
                    : <button className="linkish ib-peek" onClick={() => setOpenId(r.id)}>📝 文面を見る</button>)}
                  <div className="ib-btns" role="group" aria-label="どうするか">
                    {g.key === 'nudge' ? (
                      <>
                        <button className="ib-btn" onClick={() => copy(r)}>📋 {copied === r.id ? 'コピーしました' : 'コピー'}</button>
                        <button className="ib-btn main" onClick={() => onDecide(r, 'nudged')}>📣 声をかけた</button>
                        {/* 今日は声をかけない。次の営業日にまた出る（2026-12-19） */}
                        <button className="ib-btn" onClick={() => onDecide(r, 'snooze', undefined, days.next)}>🕐 明日にまわす</button>
                        {/* 電話で済んだ・もう来た など。回答待ちも終える（2026-12-19） */}
                        <button className="ib-btn" onClick={() => onDecide(r, 'resolve')}>✔️ もう済んだ</button>
                        <button className="ib-btn" onClick={() => onDecide(r, 'cancel')}
                          title="頼んだこと自体をやめる（回答待ちも閉じます）">🛑 やめる</button>
                      </>
                    ) : g.key === 'resolved' ? (
                      <button className="ib-btn main" onClick={() => onDecide(r, 'resolve')}>✅ 済みにする</button>
                    ) : g.key === 'cleanup' ? (
                      <>
                        {/* 消すのは音声だけ。文字起こし・会議メモは残る。ドライブのゴミ箱から30日は戻せる */}
                        <button className="ib-btn main" onClick={() => onDecide(r, 'trash')}>🗑️ ゴミ箱へ</button>
                        <button className="ib-btn" onClick={() => onDecide(r, 'keep')}>📌 残す</button>
                      </>
                    ) : g.key === 'improve' ? (
                      <button className="ib-btn main" onClick={() => onDecide(r, 'adopt')}>✅ 採用する</button>
                    ) : g.key === 'roadmap' ? (
                      roadmapButtons(r).map((b) => (
                        <button key={b.key} className="ib-btn main" onClick={() => onDecide(r, b.key)}>{b.label}</button>
                      ))
                    ) : (
                      <>
                        <button className="ib-btn main" onClick={() => onDecide(r, mainAction(g.key).key)}>
                          {mainAction(g.key).label}
                        </button>
                        {/* AIが作るものをそのまま書く（2026-12-18 先生の声「AIの基準がわからない」） */}
                        {r.aiCan && (
                          <button className="ib-btn" onClick={() => onDecide(r, 'ai')}>🤖 {r.aiCan}</button>
                        )}
                        {/* すでに終わっていた件。やることにも返事待ちにも入れずに閉じる（2026-12-19） */}
                        <button className="ib-btn" onClick={() => onDecide(r, 'resolve')}>✔️ もう済んだ</button>
                        {snoozeAt !== r.id && (
                          <button className="ib-btn" onClick={() => setSnoozeAt(r.id)}>⏸️ 保留</button>
                        )}
                        <button className="ib-btn" onClick={() => onDecide(r, 'cancel')}
                          title="この件はやらないことにした">🛑 やめる</button>
                        {/* 担当がほかの人の件。上のボタンはどれも「自分の件」が前提だった（2026-12-22 先生の声） */}
                        <button className="ib-btn" onClick={() => onDecide(r, 'notmine')}
                          title="担当はほかの人。どこにも入れずに閉じる">🙅 私の仕事ではない</button>
                        {/* もとは右端の小さな ✕。意味が伝わらなかったので文字にした（2026-12-22） */}
                        <button className="ib-btn" onClick={() => onDecide(r, 'drop')}
                          title="お知らせなど。どこにも入れずに閉じる">✕ 載せなくていい</button>
                      </>
                    )}
                    {(MINE.includes(g.key) || (g.key === 'roadmap' && r.roadmapKind === 'missing')) && askWho !== r.id && (
                      <button className="ib-btn" onClick={() => { setAskWho(r.id); setWhoText(''); }}>👥 人に頼む</button>
                    )}
                    {(g.key === 'resolved' || g.key === 'improve' || g.key === 'roadmap') && (
                      <button className="ib-x" onClick={() => onDecide(r, 'drop')}
                        title="不要（受信箱から外す）" aria-label="不要">✕</button>
                    )}
                  </div>
                  {snoozeAt === r.id && (
                    <div className="ib-ask">
                      <span className="ib-who">いつ戻す？</span>
                      <button className="ib-btn" onClick={() => { onDecide(r, 'snooze', undefined, days.next); setSnoozeAt(null); }}>
                        次の営業日 {formatLong(days.next)}</button>
                      <button className="ib-btn" onClick={() => { onDecide(r, 'snooze', undefined, days.week); setSnoozeAt(null); }}>
                        来週 {formatLong(days.week)}</button>
                      <input className="textin ib-date" type="date" min={addDays(today, 1)} aria-label="日付を選ぶ"
                        onChange={(e) => { if (e.target.value) { onDecide(r, 'snooze', undefined, e.target.value); setSnoozeAt(null); } }} />
                      <button className="linkish" type="button" onClick={() => setSnoozeAt(null)}>やめる</button>
                    </div>
                  )}
                  {askWho === r.id && (
                    <form className="ib-ask" onSubmit={(e) => {
                      e.preventDefault();
                      if (!whoText.trim()) return;
                      onDecide(r, 'delegate', whoText.trim());
                      setAskWho(null);
                    }}>
                      <input className="textin" autoFocus placeholder="誰に（例：レイ先生）" value={whoText}
                        onChange={(e) => setWhoText(e.target.value)} />
                      <button className="ib-btn main" type="submit">👀 頼んで見張る</button>
                      <button className="linkish" type="button" onClick={() => setAskWho(null)}>やめる</button>
                    </form>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}

      {aiWaiting.length > 0 && (
        <section className="ib-group g-ai">
          <h4 className="ib-h"><span className="ib-icon">🤖</span>AIに任せたもの<span className="ib-n">{aiWaiting.length}</span></h4>
          {aiWaiting.map((r) => (
            <div className="ib-item" key={r.id}>
              <div className="ib-row static">
                <span className="ib-what">{r.title}</span>
                <button className="linkish" onClick={() => onUndo(r)}>戻す</button>
              </div>
              {r.draft ? (
                <>
                  <pre className="inbox-draft">{r.draft}</pre>
                  <div className="ib-btns">
                    <button className="ib-btn b-copy" onClick={() => copy(r)}>📋 {copied === r.id ? 'コピーしました' : 'コピー'}</button>
                    <button className="ib-btn" onClick={() => onDecide(r, 'drop')}>✅ 済んだ</button>
                  </div>
                </>
              ) : (
                <div className="ib-who">🌙 今夜、下書きを作ります</div>
              )}
            </div>
          ))}
        </section>
      )}

      {snoozed.length > 0 && (
        <button className="linkish ib-more" onClick={() => setShowSnoozed((v) => !v)}>
          {showSnoozed ? '保留中を隠す' : `⏸️ 保留中（${snoozed.length}）`}
        </button>
      )}
      {showSnoozed && snoozed.map((r) => (
        <div className="ib-done" key={r.id}>
          <span>⏸️ {formatShort(r.snoozeUntil!)}に戻る　{r.title}</span>
          <button className="linkish" onClick={() => onUndo(r)}>今すぐ戻す</button>
        </div>
      ))}

      {decided.length > 0 && (
        <button className="linkish ib-more" onClick={() => setShowDecided((v) => !v)}>
          {showDecided ? '決めたものを隠す' : `決めたもの（${decided.length}）`}
        </button>
      )}
      {showDecided && decided.map((r) => (
        <div className="ib-done" key={r.id}>
          <span>
            {r.group === 'roadmap' && r.decision === 'ai' ? '📝 今夜ロードマップに書きます'
              : r.appliedAt ? (r.group === 'improve' ? '🔧 反映しました'
                : r.group === 'cleanup' ? '🗑️ ゴミ箱に移しました' : '📝 ロードマップに書きました')
                : r.decision === 'adopt' ? '🔧 採用（今夜反映）'
                : r.decision && DECIDED_LABEL[r.decision]}　{r.title}
          </span>
          {/* 合わせた・書いたものは戻せない（元の値を持っていない）ので、戻すを出さない */}
          {r.decision !== 'apply' && !r.appliedAt && (
            <button className="linkish" onClick={() => onUndo(r)}>戻す</button>
          )}
        </div>
      ))}
    </div>
  );
}
