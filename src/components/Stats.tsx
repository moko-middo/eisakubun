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
  // 全問やったドリルの中で、1回目の正答率がそれまでの最高を超えたドリル（古い順に見る）
  const records = new Set<string>()
  let top = -1
  for (const r of [...reports].reverse()) {
    if (r.tried < r.total) continue
    const first = pct(r.firstCorrect, r.tried)
    if (top >= 0 && first > top) records.add(r.name)
    top = Math.max(top, first)
  }
  const praise = (r: (typeof reports)[number], first: number) => [
    ...(first >= 70 ? ['🌟 ほぼ完璧'] : first >= 50 ? ['⭐ すごい'] : []),
    ...(r.tried >= r.total && r.finalCorrect >= r.total ? ['🏅 完走'] : []),
    ...(records.has(r.name) ? ['🏆 ベスト'] : []),
  ]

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
                <th>1回目の正答率</th>
                <th>最終正解</th>
                <th>ほめ</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => {
                const first = pct(r.firstCorrect, r.tried)
                const badges = praise(r, first)
                const final = pct(r.finalCorrect, r.tried)
                return (
                  <tr key={r.name}>
                    <td>
                      {r.label.replace(' のドリル', '')}
                      <span className="sub">
                        全{r.total}問{r.tried < r.total && `・${r.tried}問解いた`}
                      </span>
                    </td>
                    <td>
                      {first}%<span className="sub">{r.firstCorrect}問</span>
                    </td>
                    <td>
                      {r.finalCorrect}問<span className="sub">{final}%</span>
                    </td>
                    <td className="praise">
                      {badges.map((b) => (
                        <span key={b}>{b}</span>
                      ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">ドリルが一覧から消えても、成績はここに残ります。「最終正解」は何回目かで正解できた問題（割合は解いた問題に対して）。1回目の正答率が50%以上で⭐すごい、70%以上で🌟ほぼ完璧、全問やって全部正解までたどり着いたら🏅完走、全問やったドリルの中で1回目の正答率がそれまでで一番高かったら🏆ベスト。</p>

      <SyncSettings />

      {logs.length > 0 && (
        <button className="sub-btn reset" onClick={() => confirm('記録をすべて消しますか？') && onReset()}>
          記録をリセット
        </button>
      )}
    </section>
  )
}
