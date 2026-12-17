import { useState } from 'react';
import type { Mindset } from '../types';
import { dayCount, formatShort, type YMD } from '../lib/dates';

/** 上に出すのは3つまで。多いと読まなくなる。 */
const VISIBLE = 3;

interface Props {
  today: YMD;
  rows: Mindset[];
  onAdd: (text: string, source: string) => void;
  onEdit: (id: string, text: string, source: string) => void;
  /** 身についた（上から外す）。null で戻す */
  onLearned: (id: string, day: YMD | null) => void;
  onDelete: (id: string) => void;
}

/** 心がけ（2026-12-17）。本などで「意識しよう」と決めたことを、身につくまで一番上に出しておく。
    期限で勝手に消さない。外すのは本人が「身についた」を押したときだけ。 */
export default function MindsetBar({ today, rows, onAdd, onEdit, onLearned, onDelete }: Props) {
  const live = rows.filter((r) => !r.deletedAt);
  const active = live.filter((r) => !r.learnedAt)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const learned = live.filter((r) => r.learnedAt)
    .sort((a, b) => (a.learnedAt! < b.learnedAt! ? 1 : -1));

  const [form, setForm] = useState<null | { id: string | null; text: string; source: string }>(null);
  const [list, setList] = useState(false);

  const save = () => {
    if (!form || !form.text.trim()) return;
    if (form.id) onEdit(form.id, form.text.trim(), form.source.trim());
    else onAdd(form.text.trim(), form.source.trim());
    setForm(null);
  };

  const shown = active.slice(0, VISIBLE);
  const more = active.length - shown.length;

  return (
    <div className="mind">
      <div className="mind-row">
        <span className="mind-k">心がけ</span>
        <div className="mind-items">
          {shown.length === 0 && !form && (
            <span className="mind-empty">本などで「意識しよう」と決めたことを、身につくまでここに出せます。</span>
          )}
          {shown.map((m) => (
            <div className="mind-item" key={m.id}>
              <span className="mind-text">{m.text}</span>
              {m.source && <span className="mind-src">{m.source}</span>}
              <span className="mind-day">{dayCount(m.createdAt, today)}日目</span>
              <span className="mind-acts">
                <button className="act" onClick={() => setForm({ id: m.id, text: m.text, source: m.source ?? '' })}>編集</button>
                <button className="act ok" onClick={() => onLearned(m.id, today)}
                  title="身についたので上から外します。一覧から戻せます。">身についた</button>
              </span>
            </div>
          ))}
          {more > 0 && <button className="linkish mind-more" onClick={() => setList(true)}>他{more}件</button>}
        </div>
        <span className="mind-tools">
          <button className="ghost" onClick={() => setForm(form ? null : { id: null, text: '', source: '' })}>
            {form && !form.id ? 'キャンセル' : '＋ 追加'}
          </button>
          {(learned.length > 0 || more > 0) && (
            <button className="ghost" onClick={() => setList((v) => !v)}>{list ? '閉じる' : '一覧'}</button>
          )}
        </span>
      </div>

      {form && (
        <div className="mind-form">
          <input className="textin" style={{ flex: '2 1 280px' }} autoFocus value={form.text}
            placeholder="例：ピッパの法則（ピッと思ったらパッとやる）"
            onChange={(e) => setForm({ ...form, text: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setForm(null); }} />
          <input className="textin" style={{ flex: '1 1 160px' }} value={form.source}
            placeholder="出典（任意）例：木下勝寿社長"
            onChange={(e) => setForm({ ...form, source: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setForm(null); }} />
          <button className="primary" disabled={!form.text.trim()} onClick={save}>{form.id ? '保存' : '追加'}</button>
          {form.id && <button onClick={() => setForm(null)}>キャンセル</button>}
        </div>
      )}

      {list && (
        <div className="mind-list">
          {more > 0 && (<>
            <p className="mind-list-h">表示中以外の心がけ</p>
            {active.slice(VISIBLE).map((m) => (
              <div className="mind-li" key={m.id}>
                <span>{m.text}{m.source && <span className="mind-src">{m.source}</span>}</span>
                <span className="mind-day">{dayCount(m.createdAt, today)}日目</span>
                <button className="act ok" onClick={() => onLearned(m.id, today)}>身についた</button>
              </div>
            ))}
          </>)}
          {learned.length > 0 && (<>
            <p className="mind-list-h">身についたもの</p>
            {learned.map((m) => (
              <div className="mind-li" key={m.id}>
                <span>{m.text}{m.source && <span className="mind-src">{m.source}</span>}</span>
                <span className="mind-day">{formatShort(m.learnedAt!)}に外した</span>
                <button className="act" onClick={() => onLearned(m.id, null)}>上に戻す</button>
                <button className="act" onClick={() => onDelete(m.id)}>削除</button>
              </div>
            ))}
          </>)}
        </div>
      )}
    </div>
  );
}
