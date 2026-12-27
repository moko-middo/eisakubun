import { useEffect, useMemo, useRef, useState } from 'react'
import { whenQuiet } from '../lib/habit'
import { speak } from '../lib/speech'
import type { Problem } from '../types'
import { grade, hintFor, matches, prepare, type Grade } from '../lib/problem'
import { EARN } from '../lib/wallet'

interface Props {
  problem: Problem
  position: string
  onAnswered: (correct: boolean, answer: string) => void
  onNext: () => void
  /** 「これも正解」ボタン（不正解のときに出す） */
  onOverride?: () => void
  /** 答え合わせ後の連続正解数 */
  combo: number
  /** 連続正解の自己ベストを更新したか */
  newBest: boolean
  /** 苦手ノートの出入りのお知らせ */
  badge?: string
  /** 連続正解のボーナス（「🔥 5連続ボーナス +30円」など） */
  bonuses?: string[]
  /** 穴うめ（覚える語句のまわりだけ組み立てる） */
  fill?: boolean
}


export function Practice({ problem, position, onAnswered, onNext, onOverride, combo, newBest, badge, bonuses, fill = false }: Props) {
  // カードの並びは、問題が変わったときだけ作り直す（同期などで同じ問題が読み直されても、並べ途中のカードが入れかわらないように）
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { tokens, blanks, cards } = useMemo(() => prepare(problem, fill), [problem.id, fill])
  const blankSet = useMemo(() => new Set(blanks), [blanks])
  const partial = blanks.length < tokens.length
  const [placed, setPlaced] = useState<number[]>([])
  const [typed, setTyped] = useState<Record<number, string>>({})
  const [hint, setHint] = useState(false)
  const [result, setResult] = useState<Grade | null>(null)
  const inputs = useRef(new Map<number, HTMLInputElement>())
  const justPlaced = useRef<number | null>(null)

  const answerText = tokens.map((t) => (t.prefix ? `${t.prefix} ${t.display}` : t.display)).join(' ')
  const canCheck = (partial ? placed.length === cards.length : placed.length > 0) && placed.every((id) => !cards[id].typed || typed[id]?.trim())

  // 入力式カードを置いたらその入力欄にフォーカス
  useEffect(() => {
    if (justPlaced.current !== null) {
      inputs.current.get(justPlaced.current)?.focus()
      justPlaced.current = null
    }
  }, [placed])

  const place = (id: number) => {
    if (result) return
    if (cards[id].typed) justPlaced.current = id
    setPlaced((p) => [...p, id])
  }
  const remove = (id: number) => {
    if (result) return
    // ドラッグで並べかえた直後のタップは、戻すにしない
    if (dragged.current) return
    setPlaced((p) => p.filter((x) => x !== id))
  }

  // ── 置いたカードをドラッグして並べかえる（タップは今までどおり戻す） ──
  const drag = useRef<{ id: number; x: number; y: number; moving: boolean } | null>(null)
  const dragged = useRef(false)
  const [dragging, setDragging] = useState<number | null>(null)
  const startDrag = (id: number, e: React.PointerEvent) => {
    if (result) return
    const t = e.target as HTMLElement
    if (t.closest('input, .chip-x')) return // 入力欄と × はそのまま
    drag.current = { id, x: e.clientX, y: e.clientY, moving: false }
    dragged.current = false
  }
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      if (!d.moving) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return
        d.moving = true
        dragged.current = true
        setDragging(d.id)
      }
      e.preventDefault()
      const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-pid]')
      if (!over) return
      const target = Number(over.dataset.pid)
      if (target === d.id) return
      const r = over.getBoundingClientRect()
      const after = e.clientX > r.left + r.width / 2
      setPlaced((p) => {
        const rest = p.filter((x) => x !== d.id)
        const at = rest.indexOf(target) + (after ? 1 : 0)
        const next = [...rest.slice(0, at), d.id, ...rest.slice(at)]
        return next.join() === p.join() ? p : next
      })
    }
    const up = () => {
      if (!drag.current) return
      drag.current = null
      setDragging(null)
      // このあと来る click（タップ扱い）を無視してから、もとに戻す
      window.setTimeout(() => (dragged.current = false), 0)
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  const check = () => {
    if (!canCheck || result) return
    const mine = placed.map((id) => (cards[id].typed ? typed[id] : cards[id].label))
    // 穴うめのときは、最初から並んでいる語と合わせた文全体で採点する
    let k = 0
    const words = partial ? tokens.map((t, i) => (blankSet.has(i) ? mine[k++] : t.prefix ? `${t.prefix} ${t.display}` : t.display)) : mine
    const g = grade(tokens, words)
    const positions = partial ? g.positions.filter((_, i) => blankSet.has(i)) : g.positions
    setResult({ ...g, positions })
    onAnswered(g.correct, words.join(' '))
    // 今日の目標に届いたときは、ファンファーレが鳴り終わってから読み上げる
    cancelSpeak.current = whenQuiet(() => speak(answerText))
  }
  // 次の問題に進んだら、待っている読み上げはやめる
  const cancelSpeak = useRef<() => void>(() => {})
  useEffect(() => () => cancelSpeak.current(), [answerText])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && result && !(e.target instanceof HTMLInputElement)) onNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [result, onNext])

  /** 入力式カードに対応する正解（置いた位置ではなく、ヒントの日本語から引く） */
  const expectedFor = (id: number) => tokens.find((t) => t.gloss === cards[id].label)

  const onInputEnter = (id: number) => {
    const typedIds = placed.filter((x) => cards[x].typed)
    const next = typedIds[typedIds.indexOf(id) + 1]
    if (next !== undefined) inputs.current.get(next)?.focus()
    else if (canCheck) check()
  }

  const bank = cards.filter((c) => !placed.includes(c.id))
  const wrongTyped = result
    ? placed
        .filter((id) => cards[id].typed)
        .map((id) => ({ got: typed[id], exp: expectedFor(id) }))
        .filter(({ got, exp }) => exp && !matches(exp, got))
    : []

  const renderPlaced = (id: number, i: number) => {
          const c = cards[id]
          const state = result ? (result.positions[i] ? ' good' : ' bad') : ''
          if (!c.typed) {
            return (
              <button
                key={id}
                data-pid={id}
                className={`chip placed${state}${dragging === id ? ' dragging' : ''}`}
                onClick={() => remove(id)}
                onPointerDown={(e) => startDrag(id, e)}
              >
                {c.label}
              </button>
            )
          }
          const exp = expectedFor(id)
          const value = typed[id] ?? ''
          return (
            <span
              key={id}
              data-pid={id}
              className={`chip typed placed${state}${dragging === id ? ' dragging' : ''}`}
              onPointerDown={(e) => startDrag(id, e)}
            >
              {c.prefix && <span className="prefix">{c.prefix}</span>}
              <input
                ref={(el) => {
                  if (el) inputs.current.set(id, el)
                  else inputs.current.delete(id)
                }}
                value={value}
                readOnly={!!result}
                placeholder={hint && exp ? hintFor(exp.accepts[0]) : c.label}
                size={Math.max(6, value.length + 1, (hint && exp ? exp.accepts[0].length : c.label.length * 2) + 1)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setTyped((t) => ({ ...t, [id]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    onInputEnter(id)
                  }
                }}
                aria-label={c.label}
              />
              {!result && (
                <button className="chip-x" onClick={() => remove(id)} aria-label="戻す">
                  ×
                </button>
              )}
            </span>
          )
  }

  return (
    <div className="practice">
      <div className="q-meta">
        <span className="tag">{problem.tag}</span>
        <span className="muted small">{position}</span>
      </div>
      <p className="ja-prompt">{problem.ja}</p>

      <div className={`answer-area${result ? (result.correct ? ' ok' : ' ng') : ''}`}>
        {placed.length === 0 && !partial && <span className="placeholder">下のカードをタップして英文を組み立てる（置いたカードはドラッグで並べかえ・タップで戻す）</span>}
        {partial
          ? (() => {
              let k = 0
              return tokens.map((t, i) => {
                if (!blankSet.has(i)) return <span key={`f${i}`} className="fixed-word">{t.prefix ? `${t.prefix} ${t.display}` : t.display}</span>
                const slot = k++
                const id = placed[slot]
                return id === undefined ? <span key={`b${i}`} className="blank-slot" /> : renderPlaced(id, slot)
              })
            })()
          : placed.map((id, i) => renderPlaced(id, i))}
      </div>

      {!result && (
        <>
          <div className="bank">
            {bank.map((c) => (
              <button key={c.id} className={`chip${c.typed ? ' typed-card' : ''}`} onClick={() => place(c.id)}>
                {c.typed && <span className="pen">✎</span>}
                {c.prefix && <span className="prefix">{c.prefix}</span>}
                {c.label}
              </button>
            ))}
          </div>
          {cards.some((c) => c.typed) && <p className="muted small legend">✎ のカードは英単語を入力します</p>}
          <div className="actions">
            <button className="sub-btn" onClick={() => setHint(true)} disabled={hint}>
              ヒント
            </button>
            <button
              className="sub-btn"
              onClick={() => {
                setPlaced([])
                setTyped({})
              }}
            >
              やり直す
            </button>
            <button className="primary-btn" onClick={check} disabled={!canCheck}>
              答え合わせ
            </button>
          </div>
          {hint && <p className="muted small">入力欄に、各単語の最初の文字と文字数を表示しました。</p>}
        </>
      )}

      {result && (
        <div className="result">
          <div className="verdict-row">
            <p className={`verdict ${result.correct ? 'ok' : 'ng'}`}>{result.correct ? '○ 正解' : '× 不正解'}</p>
            {result.correct && <span className="earn">💰 +{EARN.correct}円</span>}
            {!result.correct && onOverride && (
              <button
                className="override-btn"
                onClick={() => {
                  setResult({ correct: true, positions: result.positions.map(() => true) })
                  onOverride()
                }}
              >
                ⭕ これも正解
              </button>
            )}
            {combo >= 2 && (
              <span key={combo} className="combo">
                🔥 {combo}連続正解{newBest && <em>自己ベスト！</em>}
              </span>
            )}
          </div>
          {bonuses && bonuses.length > 0 && (
            <p className="combo-bonus">
              {bonuses.map((b) => (
                <span key={b}>💰 {b}</span>
              ))}
            </p>
          )}
          {badge && <p className="note-badge">{badge}</p>}
          <div className="model">
            <span className="muted small">模範解答</span>
            <p>
              {tokens.map((t, i) => (
                <span key={i}>
                  {i > 0 && ' '}
                  {t.prefix && `${t.prefix} `}
                  {t.gloss ? <strong>{t.display}</strong> : t.display}
                </span>
              ))}
              <button className="speak" onClick={() => speak(answerText)} aria-label="読み上げ">
                🔊
              </button>
            </p>
          </div>
          {wrongTyped.length > 0 && (
            <ul className="spelling">
              {wrongTyped.map(({ got, exp }, i) => (
                <li key={i}>
                  <span className="got">{got}</span> → <strong>{exp!.accepts[0]}</strong>
                  <span className="muted small">（{exp!.gloss}）</span>
                </li>
              ))}
            </ul>
          )}
          {problem.note && <p className="note">{problem.note}</p>}
          <button className="primary-btn next" onClick={onNext}>
            次へ
          </button>
        </div>
      )}
    </div>
  )
}
