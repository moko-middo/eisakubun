import { SyncSettings } from './SyncSettings'

const GOALS = [5, 10, 20, 30]

interface Props {
  hasLogs: boolean
  onReset: () => void
  goal: number
  onGoalChange: (goal: number) => void
  fill: boolean
  onFillChange: (fill: boolean) => void
}

/** 設定タブ：1日の目標・GitHub と同期・記録のリセット */
export function Settings({ hasLogs, onReset, goal, onGoalChange, fill, onFillChange }: Props) {
  return (
    <section>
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
        <label>
          組み立て方
          <select value={fill ? 'fill' : 'all'} onChange={(e) => onFillChange(e.target.value === 'fill')}>
            <option value="fill">覚える語句のまわりだけ</option>
            <option value="all">文全体</option>
          </select>
        </label>
      </div>

      <SyncSettings />

      {hasLogs && (
        <button className="sub-btn reset" onClick={() => confirm('記録をすべて消しますか？') && onReset()}>
          記録をリセット
        </button>
      )}
    </section>
  )
}
