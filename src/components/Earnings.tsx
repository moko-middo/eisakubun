import { useState } from 'react'
import { yen, type DayEarning } from '../lib/wallet'

const WALLET_URL = 'https://moko-middo.github.io/wallet/'

const md = (date: string) => {
  const d = new Date(`${date}T12:00:00`)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 履歴に最初に出す件数（「もっと見る」で全部） */
const HISTORY = 10

/**
 * このアプリでかせいだお金（残高ではなく、これまでにかせいだ合計と履歴）。
 * 使い道（残高・PROGOS・自分へのごほうび）は、お財布アプリ（moko-middo/wallet）で決める
 */
export function Earnings({ days, onBack }: { days: DayEarning[]; onBack: () => void }) {
  const [showAll, setShowAll] = useState(false)
  const earned = days.reduce((s, d) => s + d.total, 0)
  const history = days.filter((d) => d.total > 0).reverse()

  return (
    <section className="rewards">
      <button className="back-link" onClick={onBack}>← もどる</button>
      <div className="balance-card">
        <span className="muted small">英作文ドリルでこれまでにかせいだ</span>
        <strong>💰 {yen(earned)}</strong>
        <a className="small" href={WALLET_URL}>
          使い道は、お財布アプリで →
        </a>
      </div>

      <h3 className="section-title">かせいだ履歴</h3>
      {history.length === 0 && <p className="muted small">まだありません。問題を解くと、ここに入ります。</p>}
      <ul className="history">
        {(showAll ? history : history.slice(0, HISTORY)).map((d) => (
          <li key={d.date}>
            <div className="history-row">
              <span className="muted small">{md(d.date)}</span>
              <span>{d.count}問解いた</span>
              <strong className="plus">+{yen(d.total)}</strong>
            </div>
            <p className="muted small">{d.lines.map((l) => `${l.label} +${l.amount}`).join('・')}</p>
          </li>
        ))}
      </ul>
      {!showAll && history.length > HISTORY && (
        <button className="link-btn small more" onClick={() => setShowAll(true)}>
          もっと見る（全 {history.length} 件）
        </button>
      )}

      <details className="earn-rules">
        <summary className="small">お金のもらい方</summary>
        <ul className="small">
          <li>1問正解：+10円</li>
          <li>今日の目標を達成：+100円</li>
          <li>連続ボーナス：+5円 × 連続日数（最大 +150円）</li>
          <li>目標を達成した日の正答率が 80% 以上：+50円</li>
          <li>目標を超えて 10問ごと：+50円</li>
          <li>30日連続ごと：+1,000円</li>
          <li>2 連続以上の正解ごと：+5円、連続正解 5 の倍数ごと：+30円、連続正解の自己ベスト更新（5 連続以上）：+50円</li>
        </ul>
      </details>
    </section>
  )
}
