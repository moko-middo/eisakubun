import type { AnswerLog } from '../types'
import { drillReports, type DrillMeta } from '../lib/notebook'
import { SyncSettings } from './SyncSettings'

interface Props {
  logs: AnswerLog[]
  drillMeta: DrillMeta[]
  onReset: () => void
  goal: number
  onGoalChange: (goal: number) => void
  bestCombo: number
}

const GOALS = [5, 10, 20, 30]
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0)

export function Stats({ logs, drillMeta, onReset, goal, onGoalChange, bestCombo }: Props) {
  const correct = logs.filter((l) => l.correct).length
  const reports = drillReports(drillMeta, logs)

  return (
    <section>
      <div className="stat-grid">
        <div className="stat">
          <span className="stat-label">解いた回数</span>
          <strong>{logs.length}</strong>
        </div>
        <div className="stat">
          <span className="stat-label">正答率</span>
          <strong>{pct(correct, logs.length)}%</strong>
        </div>
        <div className="stat">
          <span className="stat-label">連続正解ベスト</span>
          <strong>🔥{bestCombo}</strong>
        </div>
      </div>

      <div className="habit-settings">
        <label>
          1日の目標
          <select value={goal} onChange={(e) => onGoalChange(Number(e.target.value))}>
            {GOALS.map((g) => (
              <option key={g} value={g}>
                {g}問
              </option>
            ))}
          </select>
        </label>
      </div>

      <h3 className="section-title">成績表</h3>
      {reports.length === 0 ? (
        <p className="muted small">ドリルを解くと、ドリルごとの成績がここに残ります。</p>
      ) : (
        <div className="report-wrap">
          <table className="report">
            <thead>
              <tr>
                <th>ドリル</th>
                <th>解いた問題</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => {
                const done = r.finalCorrect >= r.total
                return (
                  <tr key={r.name}>
                    <td>{r.label.replace(' のドリル', '')}</td>
                    <td className={done ? 'good' : ''}>
                      {done && '✓ '}
                      {r.finalCorrect} / {r.total}問
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">ドリルが一覧から消えても、成績はここに残ります。「解いた問題」は正解までたどり着いた問題の数で、全部解いたドリルは緑になります。</p>

      <SyncSettings />

      {logs.length > 0 && (
        <button className="sub-btn reset" onClick={() => confirm('記録をすべて消しますか？') && onReset()}>
          記録をリセット
        </button>
      )}
    </section>
  )
}
