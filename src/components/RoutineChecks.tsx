import type { Routine } from '../data/routines';
import type { DayLog } from '../types';
import SectionTitle from './SectionTitle';

interface Props {
  eligible: Routine[];
  log: DayLog;
  /** 暦のうえで勤務日か（土日祝でないか） */
  calendarSaysWork: boolean;
  /** 実際に今日を出勤として扱っているか */
  working: boolean;
  onToggle: (id: string, on: boolean) => void;
  onSetWorking: (v: boolean) => void;
}

export default function RoutineChecks(p: Props) {
  const daily = p.eligible.filter((r) => r.cadence === 'daily');
  const weekly = p.eligible.filter((r) => r.cadence === 'weekly');
  const monthly = p.eligible.filter((r) => r.cadence.startsWith('monthly'));

  if (!p.working) {
    return (
      <div className="card">
        <SectionTitle icon="📋" tone="ok">定例業務</SectionTitle>
        <p className="empty">
          {p.calendarSaysWork
            ? '本日は休務として記録しました。'
            : '本日は勤務日ではありません。'}
        </p>
        <div style={{ textAlign: 'right', marginTop: 8 }}>
          <button onClick={() => p.onSetWorking(true)}>本日は勤務</button>
        </div>
      </div>
    );
  }

  const row = (r: Routine, num: number | null) => {
    const on = p.log.checked.includes(r.id);
    return (
      <label className={`chk${on ? ' on' : ''}`} key={r.id}>
        <input type="checkbox" checked={on}
          onChange={(e) => p.onToggle(r.id, e.target.checked)} />
        <span>{r.label}</span>
        {num !== null && <span className="kbd hide-phone">{num}</span>}
      </label>
    );
  };

  const doneN = p.eligible.filter((r) => p.log.checked.includes(r.id)).length;
  const allN = p.eligible.length;
  return (
    <div className="card">
      <div className="rowbar">
        <SectionTitle icon="📋" tone="ok" count={allN ? `${doneN} / ${allN}` : undefined}>定例業務</SectionTitle>
        <button className="ghost" onClick={() => p.onSetWorking(false)}>本日は休務</button>
      </div>
      {allN > 0 && (
        <div className="progress" role="img" aria-label={`${allN}件中${doneN}件済み`}>
          <span style={{ width: `${Math.round((doneN / allN) * 100)}%` }} />
        </div>
      )}
      {daily.map((r, i) => row(r, i + 1))}
      {weekly.length > 0 && <p className="divider">今週</p>}
      {weekly.map((r) => row(r, null))}
      {monthly.length > 0 && <p className="divider">今月</p>}
      {monthly.map((r) => row(r, null))}
    </div>
  );
}
