// Firestore との出入り口。
// 自前の楽観的更新は書かない。persistentLocalCache に任せ、setDoc を呼ぶだけにする。
import { useEffect, useState } from 'react';
import {
  arrayRemove, arrayUnion, collection, deleteField, doc, onSnapshot, setDoc, updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  CompetitorNews, DayLog, InboxDecision, InboxItem, MailMeta, Mindset, Stalled, Task,
} from '../types';
import { logicalToday, type YMD } from './dates';

const ROOT = ['cockpit', 'main'] as const;
export const tasksCol = () => collection(db, ROOT[0], ROOT[1], 'tasks');
export const stalledCol = () => collection(db, ROOT[0], ROOT[1], 'stalled');
export const competitorCol = () => collection(db, ROOT[0], ROOT[1], 'competitorNews');
export const inboxCol = () => collection(db, ROOT[0], ROOT[1], 'inbox');
export const mailMetaDoc = () => doc(db, ROOT[0], ROOT[1], 'meta', 'mail');
export const mindsetCol = () => collection(db, ROOT[0], ROOT[1], 'mindsets');
export const logDoc = (date: YMD) => doc(db, ROOT[0], ROOT[1], 'logs', date);

export interface SyncState {
  /** サーバーへ送れていない書き込みの件数 */
  pending: number;
  /** キャッシュから読んでいる（＝サーバーと未同期）か */
  fromCache: boolean;
  /** 直近のエラーコード。null なら正常 */
  errorCode: string | null;
  /** 最後にサーバーから読めた時刻 */
  lastServerAt: Date | null;
}

const initialSync: SyncState = {
  pending: 0, fromCache: false, errorCode: null, lastServerAt: null,
};

/** コレクションを購読する。metadata を必ず UI に出せる形で返す。 */
function useCollection<T>(
  make: () => ReturnType<typeof collection>,
  key: string,
  /** 欄が欠けたデータを補う。画面以外（AIやスクリプト）から入ったデータでも画面が落ちないように */
  fix: (row: T) => T = (row) => row,
): [T[], SyncState] {
  const [rows, setRows] = useState<T[]>([]);
  const [sync, setSync] = useState<SyncState>(initialSync);

  useEffect(() => {
    const un = onSnapshot(
      make(),
      { includeMetadataChanges: true },
      (snap) => {
        setRows(snap.docs.map((d) => fix({ id: d.id, ...d.data() } as T)));
        setSync((s) => ({
          pending: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
          fromCache: snap.metadata.fromCache,
          errorCode: null,
          lastServerAt: snap.metadata.fromCache ? s.lastServerAt : new Date(),
        }));
      },
      (err) => setSync((s) => ({ ...s, errorCode: err.code || String(err) })),
    );
    return un;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return [rows, sync];
}

/** 2026-12-22：nudges の無い1件で画面全体が開かなくなったので、読むときに補う */
function fixStalled(r: Stalled): Stalled {
  return {
    ...r,
    who: r.who ?? '（相手）',
    what: r.what ?? '（内容なし）',
    requestedAt: r.requestedAt ?? r.dueDate ?? logicalToday(),
    nudges: Array.isArray(r.nudges) ? r.nudges : [],
  };
}

function fixTask(t: Task): Task {
  return { ...t, title: t.title ?? '（題名なし）', createdAt: t.createdAt ?? t.dueDate ?? logicalToday() };
}

export function useTasks() { return useCollection<Task>(tasksCol, 'tasks', fixTask); }
export function useStalled() { return useCollection<Stalled>(stalledCol, 'stalled', fixStalled); }
export function useCompetitorNews() { return useCollection<CompetitorNews>(competitorCol, 'competitorNews'); }
export function useInbox() { return useCollection<InboxItem>(inboxCol, 'inbox'); }
export function useMindsets() { return useCollection<Mindset>(mindsetCol, 'mindsets'); }

/** 前日の記録だけを読む（今朝の候補を決めるのに使う。書き込みはしない） */
export function useYesterdayLog(date: YMD): DayLog | null {
  const [log, setLog] = useState<DayLog | null>(null);
  useEffect(() => {
    const un = onSnapshot(logDoc(date), (snap) => {
      const raw = (snap.data() as Partial<DayLog> | undefined) ?? null;
      setLog(raw ? { ...raw, checked: raw.checked ?? [] } : null);
    }, () => setLog(null));
    return un;
  }, [date]);
  return log;
}

export function useDayLog(date: YMD): [DayLog, SyncState] {
  const [log, setLog] = useState<DayLog>({ checked: [] });
  const [sync, setSync] = useState<SyncState>(initialSync);

  useEffect(() => {
    const un = onSnapshot(
      logDoc(date),
      { includeMetadataChanges: true },
      (snap) => {
        // Firestore は「書いたフィールドしか無い」ので、checked が無い記録が普通に存在する。
        // （例：先に「今日は出勤」だけ押した日）。ここで一度だけ形を整える。
        // これを怠ると log.checked.includes(...) で画面ごと落ちる。
        const raw = (snap.data() as Partial<DayLog> | undefined) ?? {};
        setLog({ ...raw, checked: raw.checked ?? [] });
        setSync((s) => ({
          pending: snap.metadata.hasPendingWrites ? 1 : 0,
          fromCache: snap.metadata.fromCache,
          errorCode: null,
          lastServerAt: snap.metadata.fromCache ? s.lastServerAt : new Date(),
        }));
      },
      (err) => setSync((s) => ({ ...s, errorCode: err.code || String(err) })),
    );
    return un;
  }, [date]);

  return [log, sync];
}

/** 直近30日ぶんの記録。「直近30日で18日」を出すのに使う。 */
export function useRecentLogs(dates: YMD[]): Record<YMD, DayLog> {
  const [logs, setLogs] = useState<Record<YMD, DayLog>>({});
  const key = dates[0] ?? '';

  useEffect(() => {
    const uns = dates.map((d) =>
      onSnapshot(logDoc(d), (snap) => {
        const data = snap.data() as DayLog | undefined;
        if (data) setLogs((prev) => ({ ...prev, [d]: data }));
      }, () => { /* 個別の失敗は帯で出るので握りつぶさず無視 */ }),
    );
    return () => uns.forEach((u) => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return logs;
}

/* ───────── 書き込み ───────── */

/** チェックの更新。配列を丸ごと setDoc しない（タブ2枚で lost update が起きる）。 */
export async function toggleCheck(date: YMD, id: string, on: boolean, eligible: string[]) {
  const ref = logDoc(date);
  // ここで checked を書かないこと。merge:true でも配列は「追記」ではなく「置き換え」なので、
  // { checked: [] } を送ると、その瞬間に今までのチェックが全部消える。
  // ドキュメントが無くても arrayUnion がフィールドごと作ってくれる。
  await setDoc(ref, { eligible }, { merge: true });
  await updateDoc(ref, { checked: on ? arrayUnion(id) : arrayRemove(id) });
}

export async function setWorked(date: YMD, worked: boolean) {
  await setDoc(logDoc(date), { worked }, { merge: true });
}

/** 論理削除の取り消し。deleteDoc を使っていないので元に戻せる。 */
export async function restoreTask(id: string) {
  await updateDoc(doc(tasksCol(), id), { deletedAt: deleteField(), doneAt: deleteField() });
}

export async function unnudge(id: string, day: YMD) {
  await updateDoc(doc(stalledCol(), id), { nudges: arrayRemove(day) });
}

export async function reopenStalled(id: string) {
  await updateDoc(doc(stalledCol(), id), {
    resolvedAt: deleteField(), outcome: deleteField(),
  });
}

/** 今日の1件を選び直す。仕事そのものには触らない。
    focusClosed は消さない（「今日は閉じた」という事実は選び直しで無かったことにならない）。 */
export async function clearFocus(date: YMD) {
  const ref = logDoc(date);
  await setDoc(ref, {}, { merge: true });   // 記録が無い日でも updateDoc が通るようにする
  await updateDoc(ref, {
    focusTaskId: deleteField(), focusResult: deleteField(), focusWhen: deleteField(),
  });
}

export async function setFocus(date: YMD, patch: Partial<DayLog>) {
  await setDoc(logDoc(date), patch, { merge: true });
}

export async function addTask(t: Omit<Task, 'id'>) {
  const id = crypto.randomUUID();
  await setDoc(doc(tasksCol(), id), t);
  return id;
}

export async function updateTask(id: string, patch: Partial<Task>) {
  await updateDoc(doc(tasksCol(), id), patch);
}

/** 並べ替え。見えている順そのままに帯と 1,2,3… を振り直して、まとめて1回で書く。
    1件ずつ書くと、途中で失敗したときに順番が混ざったまま残る。 */
export async function reorderTasks(items: { id: string; first: boolean }[]) {
  const b = writeBatch(db);
  items.forEach(({ id, first }, i) =>
    b.update(doc(tasksCol(), id), { order: i + 1, first }));
  await b.commit();
}

/** 自動の順に戻す。order だけを消す。帯（先にやる）は本人の判断なので残す。 */
export async function clearTaskOrder(ids: string[]) {
  const b = writeBatch(db);
  ids.forEach((id) => b.update(doc(tasksCol(), id), { order: deleteField() }));
  await b.commit();
}

/** 「先にやる」帯を空にする。順番には触らない。 */
export async function clearTaskBand(ids: string[]) {
  const b = writeBatch(db);
  ids.forEach((id) => b.update(doc(tasksCol(), id), { first: deleteField() }));
  await b.commit();
}

/** 題名・〆切・重要を直す。
    〆切を空にしたときは deleteField で消す。undefined を渡しても
    ignoreUndefinedProperties が無視するので、いつまでも消えない。 */
export async function editTask(
  id: string,
  patch: { title: string; important: boolean; dueDate: YMD | null; startDate: YMD | null },
) {
  await updateDoc(doc(tasksCol(), id), {
    title: patch.title,
    important: patch.important,
    dueDate: patch.dueDate ?? deleteField(),
    startDate: patch.startDate ?? deleteField(),
  });
}

export async function addStalled(s: Omit<Stalled, 'id'>) {
  const id = crypto.randomUUID();
  await setDoc(doc(stalledCol(), id), s);
  return id;
}

/** 返事待ちの期限。あとから入れられるようにする（エステル経由で足したものには入っていない）。 */
export async function setStalledDue(id: string, dueDate: YMD | null) {
  await updateDoc(doc(stalledCol(), id),
    dueDate ? { dueDate } : { dueDate: deleteField() });
}

/** 返事待ちの依頼先・依頼内容・期限を直す（入力の打ち間違いを直せるようにする）。 */
export async function editStalled(id: string, patch: { who: string; what: string; dueDate: YMD | null }) {
  await updateDoc(doc(stalledCol(), id), {
    who: patch.who,
    what: patch.what,
    dueDate: patch.dueDate ?? deleteField(),
  });
}

/** 声をかけた。arrayUnion なので同じ日に何度押しても1件にしかならない。 */
export async function nudge(id: string, today: YMD) {
  await updateDoc(doc(stalledCol(), id), { nudges: arrayUnion(today) });
}

export async function resolveStalled(id: string, today: YMD, outcome: Stalled['outcome']) {
  await updateDoc(doc(stalledCol(), id), { resolvedAt: today, outcome });
}

/** 競合の動きを「見た」にする／戻す。記事そのものは消さない。 */
export async function setCompetitorSeen(id: string, day: YMD | null) {
  await updateDoc(doc(competitorCol(), id), day ? { seenAt: day } : { seenAt: deleteField() });
}

/* ───── 心がけ ───── */
export async function addMindset(text: string, source: string, today: YMD) {
  const m: Omit<Mindset, 'id'> = { text, createdAt: today, ...(source ? { source } : {}) };
  await setDoc(doc(mindsetCol(), crypto.randomUUID()), m);
}
export async function editMindset(id: string, text: string, source: string) {
  await updateDoc(doc(mindsetCol(), id), { text, source: source || deleteField() });
}
export async function setMindsetLearned(id: string, day: YMD | null) {
  await updateDoc(doc(mindsetCol(), id), day ? { learnedAt: day } : { learnedAt: deleteField() });
}
/** 消すのは論理削除（バックアップから戻せるように）。 */
export async function deleteMindset(id: string, today: YMD) {
  await updateDoc(doc(mindsetCol(), id), { deletedAt: today });
}

/* ───── 判断の受信箱（2026-12-18） ───── */

/** 夜の仕分けの記録。無ければ null（まだ一度も動いていない）。 */
export function useMailMeta(): MailMeta | null {
  const [m, setM] = useState<MailMeta | null>(null);
  useEffect(() => onSnapshot(mailMetaDoc(), (s) => setM(s.exists() ? (s.data() as MailMeta) : null)), []);
  return m;
}

/** ボタンを押した。「自分」はやることへ、「任せる」は返事待ちへ、同じ一括書き込みで入れる。
    途中で失敗して「決めたのに、どこにも入っていない」が起きないようにするため。 */
export async function decideInbox(item: InboxItem, decision: InboxDecision, today: YMD, who?: string, until?: YMD) {
  // 「👥 人に頼む」で名前を入れたときは、その人を依頼先にする
  if (who) item = { ...item, who };
  const b = writeBatch(db);
  const patch: Partial<InboxItem> = { decision, decidedAt: today };
  // ロードマップから足すものは【改革】を付ける（改革の地図の数え方に合わせる）
  const title = item.group === 'roadmap' ? `【改革】${item.title}` : item.title;
  if (decision === 'self') {
    const id = crypto.randomUUID();
    const t: Omit<Task, 'id'> = { title, important: item.group === 'top', createdAt: today };
    if (item.dueDate) t.dueDate = item.dueDate;
    b.set(doc(tasksCol(), id), t);
    patch.taskId = id;
  } else if (decision === 'delegate') {
    const id = crypto.randomUUID();
    const s: Omit<Stalled, 'id'> = {
      who: item.who || '（相手）', what: title, requestedAt: item.mailDate || today, nudges: [],
    };
    if (item.dueDate) s.dueDate = item.dueDate;
    b.set(doc(stalledCol(), id), s);
    patch.stalledId = id;
  } else if (decision === 'resolve' && item.targetStalledId) {
    b.update(doc(stalledCol(), item.targetStalledId), { resolvedAt: today, outcome: 'done' });
  } else if (decision === 'cancel' && item.targetStalledId) {
    // 頼んだこと自体をやめる。回答待ちも「取り下げ」で閉じる
    b.update(doc(stalledCol(), item.targetStalledId), { resolvedAt: today, outcome: 'dropped' });
  } else if (decision === 'snooze' && until) {
    patch.snoozeUntil = until;
  } else if (decision === 'nudged' && item.targetStalledId) {
    b.update(doc(stalledCol(), item.targetStalledId), { nudges: arrayUnion(today) });
    patch.nudgedOn = today;
  } else if (decision === 'apply' && item.group === 'roadmap') {
    // ロードマップを正として司令塔を直す。期日のずれ→期日を合わせる／中止・保留なのに残っている→閉じる
    const ref = item.targetTaskId ? doc(tasksCol(), item.targetTaskId)
      : item.targetStalledId ? doc(stalledCol(), item.targetStalledId) : null;
    if (ref && item.roadmapKind === 'dueDiff' && item.dueDate) b.update(ref, { dueDate: item.dueDate });
    if (ref && item.roadmapKind === 'stillOpen') {
      b.update(ref, item.targetTaskId ? { deletedAt: today } : { resolvedAt: today, outcome: 'dropped' });
    }
  }
  b.update(doc(inboxCol(), item.id), patch);
  await b.commit();
}

/** 決めたのを戻す。作ったやること・返事待ちは消さずに「削除済み／取り下げ」にする。 */
export async function undoInbox(item: InboxItem, today: YMD) {
  const b = writeBatch(db);
  if (item.taskId) b.update(doc(tasksCol(), item.taskId), { deletedAt: today });
  if (item.stalledId) b.update(doc(stalledCol(), item.stalledId), { resolvedAt: today, outcome: 'dropped' });
  if ((item.decision === 'resolve' || item.decision === 'cancel') && (item.group === 'resolved' || item.group === 'nudge') && item.targetStalledId) {
    b.update(doc(stalledCol(), item.targetStalledId), { resolvedAt: deleteField(), outcome: deleteField() });
  }
  if (item.nudgedOn && item.targetStalledId) {
    b.update(doc(stalledCol(), item.targetStalledId), { nudges: arrayRemove(item.nudgedOn) });
  }
  b.update(doc(inboxCol(), item.id), {
    decision: deleteField(), decidedAt: deleteField(), taskId: deleteField(), stalledId: deleteField(),
    nudgedOn: deleteField(), snoozeUntil: deleteField(),
  });
  await b.commit();
}
