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
