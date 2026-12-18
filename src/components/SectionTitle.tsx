import type { ReactNode } from 'react';

/** 見出しの共通部品。名前は短く、説明は小さく添える。
    2026-12-19 デザインの統一：左に小さな色つきの四角いアイコン、右に件数の丸い札。
    tone はアイコンの台の色（accent＝受信箱、warn＝回答待ち、ok＝定例業務、なし＝灰色）。 */
export default function SectionTitle({ children, note, icon, tone, count }: {
  children: ReactNode; note?: string; icon?: string; tone?: 'accent' | 'warn' | 'ok'; count?: ReactNode;
}) {
  return (
    <p className="sec">
      {icon && <span className={`sec-ic${tone ? ` t-${tone}` : ''}`} aria-hidden="true">{icon}</span>}
      {children}
      {count !== undefined && count !== null && <span className="sec-n">{count}</span>}
      {note && <span className="note">{note}</span>}
    </p>
  );
}
