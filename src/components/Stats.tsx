import { useState } from 'react'
import { localDate } from '../lib/habit'
import type { AnswerLog, Problem } from '../types'

interface Props {
  logs: AnswerLog[]
  bestCombo: number
  /** 1 日の目標（色の濃さの目安） */
  goal: number
  /** 問題の中身（苦手ノートのコピーも含む） */
  lookup: Map<string, Problem>
}

const WEEK = ['日', '月', '火', '水', '木', '金', '土']
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0)

/** 履歴タブ: がんばった日がひと目で分かるカレンダー。日をタップすると、その日に解いた問題 */
export function Stats({ logs, bestCombo, goal, lookup }: Props) {
  const now = new Date()
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1))
  const [picked, setPicked] = useState<string | null>(null)

  const correct = logs.filter((l) => l.correct).length
  const byDay = new Map<string, AnswerLog[]>()
  for (const l of logs) {
    const d = localDate(new Date(l.at))
    byDay.set(d, [...(byDay.get(d) ?? []), l])
  }
  const levelOf = (n: number) => (n === 0 ? 0 : n < goal ? 1 : n < goal * 2 ? 2 : 3)

  // カレンダーのマス（月の初めの曜日まで空ける）
  const y = month.getFullYear()
  const m = month.getMonth()
  const days = new Date(y, m + 1, 0).getDate()
  const cells: (string | null)[] = [...Array(new Date(y, m, 1).getDay()).fill(null)]
  for (let d = 1; d <= days; d++) cells.push(localDate(new Date(y, m, d)))
  const monthDays = cells.filter((c): c is string => !!c && byDay.has(c))
  const monthCount = monthDays.reduce((s, d) => s + byDay.get(d)!.length, 0)
  const today = localDate(now)
  const isThisMonth = y === now.getFullYear() && m === now.getMonth()

  const dayLogs = picked ? [...(byDay.get(picked) ?? [])].sort((a, b) => a.at.localeCompare(b.at)) : []

  return (
    <section className="calendar-page">
      <div className="effort">
        <div>
          <strong>{logs.length}</strong>
          <span className="small muted">問解いた</span>
        </div>
        <div>
          <strong>{pct(correct, logs.length)}%</strong>
          <span className="small muted">正答率</span>
        </div>
        <div>
          <strong>🔥 {bestCombo}</strong>
          <span className="small muted">連続正解ベスト</span>
        </div>
      </div>

      <div className="cal-head">
        <button className="link-btn" onClick={() => setMonth(new Date(y, m - 1, 1))} aria-label="前の月">
          ‹
        </button>
        <strong>
          {y}年{m + 1}月
        </strong>
        <button className="link-btn" onClick={() => setMonth(new Date(y, m + 1, 1))} disabled={isThisMonth} aria-label="次の月">
          ›
        </button>
      </div>
      <p className="muted small cal-sum">
        この月：{monthDays.length}日・{monthCount}問
      </p>

      <div className="cal">
        {WEEK.map((w) => (
          <span key={w} className="cal-week small muted">
            {w}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />
          const n = byDay.get(d)?.length ?? 0
          return (
            <button
              key={d}
              className={`cal-day lv${levelOf(n)}${d === today ? ' today' : ''}${d === picked ? ' picked' : ''}`}
              onClick={() => setPicked(d === picked ? null : d)}
              disabled={n === 0}
            >
              <span className="cal-date">{Number(d.slice(8))}</span>
              {n > 0 && <span className="cal-n">{n}</span>}
            </button>
          )
        })}
      </div>
      <p className="muted small cal-legend">
        <span className="cal-key lv1" /> 少し　<span className="cal-key lv2" /> {goal}問以上　<span className="cal-key lv3" /> {goal * 2}問以上
      </p>

      {picked && (
        <>
          <h3 className="section-title">
            {Number(picked.slice(5, 7))}/{Number(picked.slice(8))} に解いた問題（{dayLogs.length}・正解 {dayLogs.filter((l) => l.correct).length}）
          </h3>
          <ul className="day-list small">
            {dayLogs.map((l) => {
              const p = lookup.get(l.problemId)
              return (
                <li key={`${l.problemId}|${l.at}`}>
                  <p>
                    {l.correct ? '⭕' : '❌'} {p?.ja ?? l.problemId}
                  </p>
                  {p && <p className="muted">{p.tag}</p>}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
