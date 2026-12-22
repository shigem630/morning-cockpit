import type { YMD } from './lib/dates';

export interface Task {
  id: string;
  title: string;
  important: boolean;
  dueDate?: YMD;
  /** 始める日。この日になるまで、毎朝の一覧には出さない（全体の画面にだけ出す）。
      未設定は「もう始まっている」扱い。 */
  startDate?: YMD;
  createdAt: YMD;
  /** 「先にやる」帯に入れているか。未設定は「そのほか」。
      〆切から自動で決めない。どれを先にやるかは本人が決めることにする。 */
  first?: boolean;
  /** 自分で並べたときの順番。小さいほど上。帯の中でだけ効く。
      触っていないものには入っていない（＝自動の順のまま）。 */
  order?: number;
  doneAt?: YMD;
  deletedAt?: YMD;   // 削除は論理削除。deleteDoc は使わない
}

export interface Stalled {
  id: string;
  what: string;
  who: string;
  requestedAt: YMD;
  /** いつまでに返してほしいか。無くてもよい（その場合は放置日数で見る）。 */
  dueDate?: YMD;
  nudges: YMD[];      // 日付の配列。arrayUnion で日単位に冪等（連打で増えない）
  resolvedAt?: YMD;
  outcome?: 'done' | 'selfDid' | 'dropped';
}

export type FocusResult = 'done' | 'started' | null;
export type WhenTag = 'am' | 'noon' | 'pm' | null;

export interface DayLog {
  checked: string[];        // RoutineId の配列
  focusTaskId?: string;
  focusResult?: FocusResult;
  focusWhen?: WhenTag;
  /** その日、最優先を「終わった」か「手はつけた」で一度でも閉じたか。
      選び直しても消さない。運用テストの判定はこの1つだけを数える。 */
  focusClosed?: boolean;
  /** その日を出勤として扱うか。未設定なら暦（平日か祝日か）に従う。
      土曜出勤も、平日の休みも、この1つで表す。 */
  worked?: boolean;
  eligible?: string[];      // その日に出す対象だったチェック項目。過去を再計算しない
}

/** 競合校の動き（2026-12-17）。書き込みは Mac の予定実行（cockpit.mjs competitor）から。
    画面では「見た」を付けるだけ。消さない（あとで月次まとめの材料にする）。 */
export interface CompetitorNews {
  id: string;
  school: string;
  summary: string;
  /** 梅光への影響・打ち手の候補（1行） */
  note?: string;
  url: string;
  date: YMD;
  seenAt?: YMD;
}

/** 心がけ（2026-12-17）。本などで「意識しよう」と決めたこと。身につくまで一番上に出す。
    外すのは本人が「身についた」を押したときだけ（期限で勝手に消さない）。 */
export interface Mindset {
  id: string;
  text: string;
  /** 出典（例：木下勝寿社長）。任意 */
  source?: string;
  createdAt: YMD;
  learnedAt?: YMD;
  deletedAt?: YMD;
}

/** 判断の受信箱（2026-12-18 段階1）。書き込みは Mac mini の夜の仕分け（inbox-push.mjs）から。
    メール本文は入れない。要約・期限・次の一手だけ。画面では先生が4つのボタンで決める。 */
export type InboxGroup = 'top' | 'waiting' | 'promise' | 'delegated' | 'quick'
  /** 返事待ちの相手から返事・報告が届いたらしい（済みにするか聞く） */
  | 'resolved'
  /** 返事待ちの声かけの日が来た（下書き付き） */
  | 'nudge'
  /** 改革ロードマップ（5-2章）と司令塔のずれ（roadmap-check.mjs が出す） */
  | 'roadmap'
  /** 週1回の振り返りでAIが出す、仕組みの改善案（2026-12-18） */
  | 'improve'
  /** 録音から6か月たった音声の整理（2026-12-20。audio-cleanup.mjs が毎月1日に出す） */
  | 'cleanup';
export type RoadmapKind = 'missing' | 'markDone' | 'dueDiff' | 'stillOpen';
/** apply＝ロードマップに合わせて司令塔の期日を直す／残っている項目を閉じる */
export type InboxDecision = 'self' | 'delegate' | 'ai' | 'drop' | 'resolve' | 'nudged' | 'apply'
  /** 保留（snoozeUntil の日に受信箱へ戻る）・やめる（2026-12-19） */
  | 'snooze' | 'cancel'
  /** 私の仕事ではない（担当がほかの人）。どこにも入れずに閉じ、週の振り返りの材料にする（2026-12-22） */
  | 'notmine'
  /** すでにある同じ項目と結びつける（ロードマップとのずれ） */
  | 'link'
  /** 改善案を採用する（翌晩の夜の仕分けが反映） */
  | 'adopt'
  /** 古い録音：音声をゴミ箱へ（次の夜に移す）／残す（以後は勧めない） */
  | 'trash' | 'keep';
export interface InboxItem {
  id: string;
  group: InboxGroup;
  title: string;
  /** 次にやること（1行） */
  next: string;
  who?: string;
  dueDate?: YMD;
  /** AIにできること（例：報告メールの下書き） */
  aiCan?: string;
  mailDate: YMD;
  /** 先生が送ったメールから拾ったものか */
  sent?: boolean;
  /** 会議録音から拾ったときの会議名（2026-12-18） */
  meeting?: string;
  /** Teamsのチャットから拾ったときのチャット名（2026-12-20） */
  teamsChat?: string;
  createdAt: YMD;
  decision?: InboxDecision;
  decidedAt?: YMD;
  /** 「自分」で作ったやること／「任せる」で作った返事待ちの id（戻すときに使う） */
  taskId?: string;
  stalledId?: string;
  /** resolved / nudge / roadmap の対象になる返事待ちの id */
  targetStalledId?: string;
  /** roadmap の対象になるやることの id */
  targetTaskId?: string;
  roadmapNo?: string;
  roadmapKind?: RoadmapKind;
  /** 「ロードマップに完了と書く」を夜に反映した日 */
  appliedAt?: YMD;
  /** 何のための作業か（ロードマップの記述からAIが1行で） */
  context?: string;
  /** すでにある同じ項目（AIが見つけたもの） */
  matchKind?: 'task' | 'stalled';
  matchId?: string;
  matchTitle?: string;
  /** 「声をかけた」を押した日（戻すときに消す） */
  nudgedOn?: YMD;
  /** 「AIへ」で夜に作られた下書き（nudge は最初から付いている）。送信は先生の手で */
  draft?: string;
  draftAt?: YMD;
  /** 夜のAIが見つけた「もう済んだらしい」根拠（1行）。閉じるのは先生（2026-12-19） */
  doneHint?: string;
  doneHintAt?: YMD;
  /** 保留にした件が受信箱へ戻る日（2026-12-19） */
  snoozeUntil?: YMD;
}

/** 夜の仕分けの記録（cockpit/main/meta/mail） */
export interface MailMeta {
  exportedAt?: string;
  nightRunAt?: string;
  dropped?: number;
  logged?: number;
  candidates?: number;
}
