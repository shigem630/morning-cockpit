import { useState, type ReactNode } from 'react';
import { formatLong, holidayName, type YMD } from '../lib/dates';

export type Theme = 'auto' | 'light' | 'dark';

interface Props {
  today: YMD;
  theme: Theme;
  onTheme: (t: Theme) => void;
  masked: boolean;
  onMask: () => void;
  userName: string;
  onLogout: () => void;
  onExport: () => void;
  exporting: boolean;
  /** 競合の新着（まだ見ていない件数）。0なら何も出さない */
  newsCount: number;
  onNews: () => void;
  /** 日付の横に置くもの（心がけ。2026-12-19 デザインの統一で、帯から日付の横の札へ） */
  beside?: ReactNode;
}

export default function TopBar(p: Props) {
  const hol = holidayName(p.today);
  // 日付だけを出し、表示切替やログアウトは「設定」の中へしまう（2026-12-17 パソコンも同じに）。
  const [menu, setMenu] = useState(false);
  return (
    <div className="top">
      <div className="date">
        {/* 西暦も出す（2026-12-19 先生の希望） */}
        {p.today.slice(0, 4)}年{formatLong(p.today)}
        {hol && <span className="sub" style={{ marginLeft: 4 }}>{hol}</span>}
        {p.newsCount > 0 && (
          <button className="top-news" onClick={p.onNews}>競合の新着 {p.newsCount}件</button>
        )}
      </div>
      {p.beside}
      <button className="menu-btn" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
        {menu ? '閉じる' : '設定'}
      </button>
      {menu && <div className="menu-veil" onClick={() => setMenu(false)} />}
      <div className={`right${menu ? ' open' : ''}`}>
        <span className="menu-user hide-phone">{p.userName}</span>
        <button onClick={p.onMask} aria-pressed={p.masked}>
          {p.masked ? '表示' : '非表示'}
        </button>
        <span className="seg">
          {(['auto', 'light', 'dark'] as Theme[]).map((t) => (
            <button key={t} aria-pressed={p.theme === t} onClick={() => p.onTheme(t)}>
              {t === 'auto' ? '自動' : t === 'light' ? '明' : '暗'}
            </button>
          ))}
        </span>
        <button className="hide-phone" onClick={p.onExport} disabled={p.exporting}
          title="現在のデータをすべてファイルに出力します（バックアップ）">
          {p.exporting ? '出力中…' : 'バックアップ'}
        </button>
        <button onClick={p.onLogout}>ログアウト</button>
        <span className="build hide-phone">build {__BUILD_TIME__}</span>
      </div>
    </div>
  );
}
