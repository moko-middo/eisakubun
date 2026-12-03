import { useState } from 'react'
import { LEVELS, PROGOS_PRICE, progosBonus, yen, type DayEarning, type Entry, type Level, type Reward } from '../lib/wallet'

export interface Progos {
  /** 前回の結果 */
  last: Level
  /** これまでで一番よかった結果 */
  best: Level
  /** 受けたが、まだ結果を入れていない */
  pending: boolean
}

interface Props {
  balance: number
  days: DayEarning[]
  entries: Entry[]
  rewards: Reward[]
  progos: Progos
  onTakeProgos: () => void
  onProgosResult: (level: Level) => void
  /** ごほうびを受け取る。記録した出入りの id を返す */
  onBuy: (r: Reward) => string
  onRate: (entryId: string, stars: number, comment: string) => void
  /** これまでの努力（解いた問題数・解いた日数） */
  effort: { answers: number; days: number }
  onAddReward: (name: string, price: number) => void
  onDeleteReward: (id: string) => void
}

const md = (iso: string) => {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 履歴に最初に出す件数（「もっと見る」で全部） */
const HISTORY = 10

export function Rewards(props: Props) {
  const { balance, days, entries, rewards, progos } = props
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [result, setResult] = useState<Level>(progos.last)
  const [showAll, setShowAll] = useState(false)
  // 受け取ったばかりのごほうび（お祝いの画面を出す）
  const [got, setGot] = useState<{ id: string; name: string; price: number } | null>(null)
  const shelf = entries.filter((e) => e.reward).sort((a, b) => b.at.localeCompare(a.at))
  const earned = days.reduce((s, d) => s + d.total, 0)
  const spent = entries.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0)

  const history = [
    ...days
      .filter((d) => d.total > 0)
      .map((d) => ({ key: `d${d.date}`, at: `${d.date}T23:59:59`, label: 'かせいだ', detail: d.lines, amount: d.total })),
    ...entries.map((e) => ({ key: e.id, at: e.at, label: e.reward ? `🎁 ${e.label}` : e.label, detail: [], amount: e.amount })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))

  const left = PROGOS_PRICE - balance
  const addReward = (e: React.FormEvent) => {
    e.preventDefault()
    const p = Number(price.replace(/[^\d]/g, ''))
    if (!name.trim() || !p) return
    props.onAddReward(name.trim(), p)
    setName('')
    setPrice('')
  }

  return (
    <section className="rewards">
      <div className="balance-card">
        <span className="muted small">いまの残高</span>
        <strong>💰 {yen(balance)}</strong>
        <span className="muted small">
          これまでにかせいだ {yen(earned + entries.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0))}・使った {yen(spent)}
        </span>
      </div>

      <div className="progos-card">
        <div className="progos-head">
          <strong>🎯 PROGOS を受ける</strong>
          <span>{yen(PROGOS_PRICE)}</span>
        </div>
        {progos.pending ? (
          <div className="progos-result">
            <p>結果のレベルを入れて、ボーナスをもらいましょう（前回 {progos.last}）</p>
            <div className="row">
              <select value={result} onChange={(e) => setResult(e.target.value as Level)} aria-label="PROGOS の結果">
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
              <button className="primary-btn" onClick={() => props.onProgosResult(result)}>
                ボーナスをもらう（+{yen(progosBonus(result, progos.last, progos.best).amount)}）
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="bar">
              <div className="bar-fill" style={{ width: `${Math.min(100, (balance / PROGOS_PRICE) * 100)}%` }} />
            </div>
            <p className="small">
              {left > 0 ? `あと ${yen(left)}（毎日の目標を続けると、1か月ほどで貯まります）` : '受けられます！'}
            </p>
            <button
              className="primary-btn"
              disabled={left > 0}
              onClick={() => confirm(`PROGOS を受けたことにして ${yen(PROGOS_PRICE)} 使いますか？`) && props.onTakeProgos()}
            >
              PROGOS を受けた（−{yen(PROGOS_PRICE)}）
            </button>
          </>
        )}
        <details className="progos-rules">
          <summary className="small">結果によるボーナス（前回 {progos.last}）</summary>
          <ul className="small">
            <li>初めて B2 以上：+20,000円</li>
            <li>前回よりレベルアップ：+15,000円</li>
            <li>前回と同じレベル：+12,000円</li>
            <li>それ以外（受けただけで）：+11,000円</li>
          </ul>
        </details>
      </div>

      <h3 className="section-title">自分へのごほうび</h3>
      {rewards.length === 0 && <p className="muted small">貯まったら使いたいごほうびを登録しておきましょう。</p>}
      <ul className="reward-list">
        {rewards.map((r) => {
          const ready = balance >= r.price
          return (
            <li key={r.id} className={ready ? 'ready' : ''}>
              <div className="reward-head">
                <strong>{r.name}</strong>
                <span>{yen(r.price)}</span>
              </div>
              <div className="bar">
                <div className="bar-fill" style={{ width: `${Math.min(100, (Math.max(balance, 0) / r.price) * 100)}%` }} />
              </div>
              <div className="reward-foot">
                {ready ? (
                  <button
                    className="primary-btn get-btn"
                    onClick={() => {
                      if (!confirm(`「${r.name}」を受け取って、${yen(r.price)} 使いますか？`)) return
                      setGot({ id: props.onBuy(r), name: r.name, price: r.price })
                    }}
                  >
                    🎁 ごほうびを受け取る
                  </button>
                ) : (
                  <span className="muted small">あと {yen(r.price - balance)}（{Math.floor((Math.max(balance, 0) / r.price) * 100)}%）</span>
                )}
                <button className="link-btn small delete-link" onClick={() => confirm(`「${r.name}」をリストから消しますか？`) && props.onDeleteReward(r.id)}>
                  削除
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      <form className="reward-form" onSubmit={addReward}>
        <input placeholder="例：カフェでケーキ" value={name} onChange={(e) => setName(e.target.value)} aria-label="ごほうびの名前" />
        <input
          placeholder="1000"
          inputMode="numeric"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-label="金額"
        />
        <span>円</span>
        <button className="sub-btn" type="submit" disabled={!name.trim() || !Number(price.replace(/[^\d]/g, ''))}>
          追加
        </button>
      </form>

      {shelf.length > 0 && (
        <>
          <h3 className="section-title">🏆 手に入れたごほうび</h3>
          <ul className="shelf">
            {shelf.map((e) => (
              <li key={e.id}>
                <div className="reward-head">
                  <strong>🎁 {e.label}</strong>
                  <span className="muted small">{md(e.at)}</span>
                </div>
                <div className="shelf-meta">
                  <span className="stars">{e.reward?.stars ? '★'.repeat(e.reward.stars) + '☆'.repeat(5 - e.reward.stars) : ''}</span>
                  <span className="muted small">{yen(-e.amount)}</span>
                </div>
                {e.reward?.comment && <p className="shelf-comment">「{e.reward.comment}」</p>}
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="section-title">お金の出入り</h3>
      <ul className="history">
        {(showAll ? history : history.slice(0, HISTORY)).map((h) => (
          <li key={h.key}>
            <div className="history-row">
              <span className="muted small">{md(h.at)}</span>
              <span>{h.label}</span>
              <strong className={h.amount < 0 ? 'minus' : 'plus'}>
                {h.amount > 0 ? '+' : '−'}
                {yen(Math.abs(h.amount))}
              </strong>
            </div>
            {h.detail.length > 0 && (
              <p className="muted small">{h.detail.map((l) => `${l.label} +${l.amount}`).join('・')}</p>
            )}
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
        </ul>
      </details>
      {got && (
        <RewardGet
          name={got.name}
          price={got.price}
          effort={props.effort}
          onClose={(stars, comment) => {
            props.onRate(got.id, stars, comment)
            setGot(null)
          }}
        />
      )}
    </section>
  )
}

const COLORS = ['#2f6f5e', '#ffe27a', '#e0a066', '#6fbfa6', '#ef7a66', '#7a4fb0']

/** ごほうびを受け取ったときのお祝い。満足度とひとことを残せる */
function RewardGet(props: {
  name: string
  price: number
  effort: { answers: number; days: number }
  onClose: (stars: number, comment: string) => void
}) {
  const [stars, setStars] = useState(5)
  const [comment, setComment] = useState('')
  const [pieces] = useState(() =>
    Array.from({ length: 80 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.8,
      duration: 2 + Math.random() * 1.6,
      color: COLORS[i % COLORS.length],
    })),
  )
  return (
    <div className="reward-get" role="dialog" aria-label="ごほうびゲット">
      <div className="confetti">
        {pieces.map((p, i) => (
          <span
            key={i}
            style={{ left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s` }}
          />
        ))}
      </div>
      <div className="reward-card">
        <div className="gift">🎁</div>
        <p className="get-title">ごほうびゲット！</p>
        <p className="get-name">{props.name}</p>
        <p className="get-effort">
          {yen(props.price)} は、これまでに解いた <strong>{props.effort.answers}問</strong>・
          <strong>{props.effort.days}日間</strong>がんばった成果です。
          <br />
          思いきり楽しんでください！
        </p>
        <p className="small muted">満足度</p>
        <div className="star-input" role="radiogroup" aria-label="満足度">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className={n <= stars ? 'on' : ''} onClick={() => setStars(n)} aria-label={`${n}`}>
              ★
            </button>
          ))}
        </div>
        <input
          className="get-comment"
          placeholder="ひとこと（例：最高においしかった！）"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <button className="primary-btn" onClick={() => props.onClose(stars, comment.trim())}>
          満足！
        </button>
      </div>
    </div>
  )
}
