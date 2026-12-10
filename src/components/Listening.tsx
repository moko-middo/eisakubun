import { useEffect, useMemo, useState } from 'react'
import { DRILLS } from '../data/drills'
import { useLocalStorage } from '../hooks/useLocalStorage'
import {
  describe,
  graduated,
  latest,
  LEVELS,
  newId,
  REASONS,
  sentenceOf,
  wordsOf,
  type Level,
  type ListenLog,
  type Reason,
  type WordMemo,
} from '../lib/listening'
import { speak, stopSpeaking } from '../lib/speech'
import { scheduleSync } from '../lib/sync'

const WEAK = '👂 聞き取り苦手'
const RATES = [1, 1.1, 1.2, 1.3]

interface Item {
  id: string
  text: string
  ja: string
  tag: string
  note?: string
  /** 聞き取り苦手の復習のときは、前回の判定 */
  prev?: ListenLog
}

/** 聞き取りタブ: ドリルの英文を 1 文ずつ聞いて、聞き取れたかを自分で判定する */
export function Listening() {
  const [logs, setLogs] = useLocalStorage<ListenLog[]>('sakubun.listen.logs', [])
  const [memos, setMemos] = useLocalStorage<WordMemo[]>('sakubun.words', [])
  const [savedRate, setRate] = useLocalStorage('sakubun.listen.rate', 1)
  const rate = RATES.includes(savedRate) ? savedRate : 1
  const [filter, setFilter] = useState(DRILLS[0]?.label ?? WEAK)
  // この回にもう出した文（聞き取り苦手は、判定が ok になるまで残るので、ひと回りずつ出す）
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState<'listen' | 'reveal' | 'why'>('listen')
  const [level, setLevel] = useState<Level | null>(null)
  const [reasons, setReasons] = useState<Set<Reason>>(new Set())
  // 英文の語をタップして選ぶ（📕 知らない単語と 🧩 言い回しで別々に）。いまどちらを選んでいるか
  const [picks, setPicks] = useState<Record<Pick, Set<number>>>({ unknown: new Set(), phrase: new Set() })
  const [pickMode, setPickMode] = useState<Pick | null>(null)
  const [replays, setReplays] = useState(0) // 文字を見る前に聞き返した回数
  const [count, setCount] = useState(0) // 何文目か（同じ文がもう一度出たときも読み上げ直すため）

  const last = useMemo(() => latest(logs), [logs])
  const weak = [...last.values()].filter((l) => !graduated(l))
  const remaining = (label: string) => DRILLS.find((d) => d.label === label)?.problems.filter((p) => !last.has(p.id)).length ?? 0

  const queue: Item[] =
    filter === WEAK
      ? weak.map((l) => ({ id: l.problemId, text: l.text, ja: l.ja, tag: l.tag, prev: l }))
      : (DRILLS.find((d) => d.label === filter)?.problems ?? [])
          .filter((p) => !last.has(p.id))
          .map((p) => ({ id: p.id, text: sentenceOf(p), ja: p.ja, tag: p.tag, note: p.note }))
  let pending = queue.filter((x) => !seen.has(x.id))
  // 聞き取り苦手をひと回りしたら、もう一周
  if (filter === WEAK && pending.length === 0 && queue.length > 0) pending = queue
  const current = pending[0]

  const play = () => {
    if (!current) return
    if (phase === 'listen') setReplays((n) => n + 1)
    speak(current.text, { rate })
  }

  // 新しい文になったら、すぐに読み上げる
  useEffect(() => {
    setPhase('listen')
    setLevel(null)
    setReasons(new Set())
    setPicks({ unknown: new Set(), phrase: new Set() })
    setPickMode(null)
    setReplays(0)
    if (current) {
      const t = window.setTimeout(() => speak(current.text, { rate }), 300)
      return () => window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, count])

  useEffect(() => () => stopSpeaking(), [])

  const choose = (f: string) => {
    stopSpeaking()
    setFilter(f)
    setSeen(new Set())
  }

  const record = (lv: Level) => {
    if (!current) return
    const why = lv === 'image' ? [] : REASONS.map((r) => r.id).filter((r) => reasons.has(r))
    const words = wordsOf(current.text)
    // 隣り合った語は 1 つの表現にまとめる（sort + it + out → sort it out）
    const chosen: string[] = []
    let prev = -2
    for (const i of why.includes('unknown') ? [...picks.unknown].sort((a, b) => a - b) : []) {
      if (i === prev + 1) chosen[chosen.length - 1] += ` ${words[i]}`
      else chosen.push(words[i])
      prev = i
    }
    // 言い回しは選んだ語を 1 つにつなぐ（離れているところは …）
    const phrase = why.includes('phrase')
      ? [...picks.phrase]
          .sort((a, b) => a - b)
          .map((i, k, a) => (k > 0 && a[k - 1] !== i - 1 ? `… ${words[i]}` : words[i]))
          .join(' ')
      : ''
    const log: ListenLog = {
      problemId: current.id,
      at: new Date().toISOString(),
      level: lv,
      ...(why.length ? { reasons: why } : {}),
      ...(replays ? { replays } : {}),
      ...(chosen.length ? { words: chosen } : {}),
      ...(phrase ? { phrase } : {}),
      text: current.text,
      ja: current.ja,
      tag: current.tag,
    }
    setLogs((prev) => [...prev, log])
    if (chosen.length || phrase) {
      setMemos((prev) => {
        const have = new Set(prev.map((m) => m.word.toLowerCase()))
        const add: WordMemo[] = chosen
          .filter((w, i) => !have.has(w.toLowerCase()) && chosen.findIndex((x) => x.toLowerCase() === w.toLowerCase()) === i)
          .map((w) => ({ id: newId(), word: w, at: log.at, source: 'listening' as const, context: current.text, ja: current.ja }))
        if (phrase && !have.has(phrase.toLowerCase()))
          add.push({ id: newId(), word: phrase, at: log.at, source: 'listening', kind: 'phrase', context: current.text, ja: current.ja })
        return [...prev, ...add]
      })
    }
    scheduleSync()
    stopSpeaking()
    setSeen((s) => new Set([...s, current.id]))
    setCount((c) => c + 1)
  }

  const toggleReason = (r: Reason) => {
    const on = !reasons.has(r)
    const n = new Set(reasons)
    if (on) n.add(r)
    else n.delete(r)
    setReasons(n)
    if (r === 'unknown' || r === 'phrase') {
      if (on) setPickMode(r)
      else {
        setPicks((p) => ({ ...p, [r]: new Set() }))
        const other: Pick = r === 'unknown' ? 'phrase' : 'unknown'
        setPickMode(n.has(other) ? other : null)
      }
    }
  }

  const toggle = (i: number) => {
    if (!pickMode) return
    setPicks((p) => {
      const n = new Set(p[pickMode])
      if (n.has(i)) n.delete(i)
      else n.add(i)
      return { ...p, [pickMode]: n }
    })
  }

  const others = DRILLS.filter((d) => d.label !== filter && remaining(d.label) > 0)
  const words = current ? wordsOf(current.text) : []

  return (
    <div className="listening">
      <div className="filter">
        <select value={filter} onChange={(e) => choose(e.target.value)} aria-label="聞き取るドリル">
          {DRILLS.map((d) => (
            <option key={d.name} value={d.label}>
              {d.label}（残り{remaining(d.label)}）
            </option>
          ))}
          <option value={WEAK} disabled={weak.length === 0 && filter !== WEAK}>
            {WEAK}（{weak.length}）
          </option>
        </select>
        {filter === WEAK && <p className="muted small review-note">映像まで届かなかった文・聞き返した文の復習中。聞き返さずに「🎬 映像」まで届けば卒業します。</p>}
      </div>

      {current ? (
        <div className="practice">
          <div className="q-meta">
            <span className="tag">{current.tag}</span>
            <span className="muted small">{filter === WEAK ? `残り ${weak.length}文` : `残り ${pending.length}文`}</span>
          </div>

          <div className="listen-controls">
            <button className="primary-btn listen-play" onClick={() => play()}>
              ▶ もう一度聞く
            </button>
            <div className="listen-rates" role="group" aria-label="速さ">
              {RATES.map((r) => (
                <button key={r} className={r === rate ? 'active' : ''} onClick={() => setRate(r)}>
                  {r === 1 ? '等速' : `${r}×`}
                </button>
              ))}
            </div>
          </div>

          {current.prev && phase === 'listen' && (
            <p className="muted small">
              前回：{describe(current.prev)}
            </p>
          )}

          {phase === 'listen' ? (
            <button className="primary-btn next" onClick={() => setPhase('reveal')}>
              文字を見る{replays ? `（聞き返し${replays}回）` : ''}
            </button>
          ) : (
            <>
              <p className="listen-text">
                {words.map((w, i) =>
                  phase === 'why' && pickMode ? (
                    <button
                      key={i}
                      className={`listen-word${picks.unknown.has(i) ? ' picked' : ''}${picks.phrase.has(i) ? ' picked-phrase' : ''}`}
                      onClick={() => toggle(i)}
                    >
                      {w}
                    </button>
                  ) : (
                    <span key={i}>{w} </span>
                  ),
                )}
              </p>
              <p className="listen-ja">{current.ja}</p>
              {current.note && <p className="note">{current.note}</p>}

              {phase === 'reveal' ? (
                <>
                  <p className="judge-q">どこまで届いた？</p>
                  <div className="levels">
                    {LEVELS.map((l) => (
                      <button
                        key={l.id}
                        className={`level-btn${l.id === 'image' ? ' ok' : ''}`}
                        onClick={() => {
                          if (l.id === 'image') record('image')
                          else {
                            setLevel(l.id)
                            setPhase('why')
                          }
                        }}
                      >
                        <b>{l.label}</b>
                        <small>{l.hint}</small>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <p className="judge-q">
                    {LEVELS.find((l) => l.id === level)!.label}まで。引っかかりは？<small>（いくつでも・なしでもOK）</small>
                  </p>
                  <div className="reasons">
                    {REASONS.map((r) => (
                      <button key={r.id} className={`reason-chip${reasons.has(r.id) ? ' on' : ''}`} onClick={() => toggleReason(r.id)}>
                        {r.label}
                      </button>
                    ))}
                  </div>
                  {reasons.has('unknown') && reasons.has('phrase') && (
                    <div className="pick-mode">
                      上の英文でタップして選ぶのは：
                      <button className={pickMode === 'unknown' ? 'on' : ''} onClick={() => setPickMode('unknown')}>
                        📕 知らない単語
                      </button>
                      <button className={pickMode === 'phrase' ? 'on' : ''} onClick={() => setPickMode('phrase')}>
                        🧩 言い回し
                      </button>
                    </div>
                  )}
                  {pickMode === 'unknown' && (
                    <p className="listen-pick-note">📕 知らなかった単語を上の英文でタップ（続けて選ぶと 1 つの表現になります）</p>
                  )}
                  {pickMode === 'phrase' && (
                    <p className="listen-pick-note">🧩 ピンと来なかった組み合わせを上の英文でタップ（例: cough と clear up）</p>
                  )}
                  <div className="judge">
                    <button className="primary-btn" onClick={() => record(level!)}>
                      記録して次へ{memoCount(reasons, picks) ? `（単語メモに${memoCount(reasons, picks)}つ）` : ''}
                    </button>
                    <button
                      className="sub-btn"
                      onClick={() => {
                        setReasons(new Set())
                        setPicks({ unknown: new Set(), phrase: new Set() })
                        setPickMode(null)
                        setPhase('reveal')
                      }}
                    >
                      戻る
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="done">
          <p>
            {filter === WEAK
              ? '🎉 聞き取り苦手を全部卒業しました！'
              : others.length > 0
                ? `🎉 ${filter}を全部聞きました！`
                : weak.length > 0
                  ? `🎉 今あるドリルは全部聞きました！完璧でなかった${weak.length}文は「${WEAK}」で復習しましょう。`
                  : '🎉 今あるドリルは全部聞きました！新しいドリルが届くのを待ちましょう。'}
          </p>
          {filter !== WEAK && others.length > 0 && (
            <div className="next-drills">
              {others.map((d) => (
                <button key={d.name} className="sub-btn" onClick={() => choose(d.label)}>
                  次は {d.label}（残り{remaining(d.label)}）
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <WordMemos memos={memos} setMemos={setMemos} />
    </div>
  )
}

/** 単語メモ: 聞き取りで知らなかった単語と、生活の中で出会った単語。毎朝のドリル作りで使う */
function WordMemos({ memos, setMemos }: { memos: WordMemo[]; setMemos: (f: (prev: WordMemo[]) => WordMemo[]) => void }) {
  const [word, setWord] = useState('')
  const [context, setContext] = useState('')
  const [all, setAll] = useState(false)
  const add = () => {
    const w = word.trim()
    if (!w) return
    setMemos((prev) =>
      prev.some((m) => m.word.toLowerCase() === w.toLowerCase())
        ? prev
        : [...prev, { id: newId(), word: w, at: new Date().toISOString(), source: 'memo', ...(context.trim() ? { context: context.trim() } : {}) }],
    )
    scheduleSync()
    setWord('')
    setContext('')
  }
  const list = [...memos].reverse()
  return (
    <section className="word-memos">
      <h3 className="section-title">📝 単語メモ（{memos.length}）</h3>
      <p className="muted small">聞き取りで「知らない」を付けた単語と、ここで足した単語は、毎朝のドリル作りに使います。会議やポッドキャストで出会った単語もどうぞ。</p>
      <div className="memo-form">
        <input value={word} onChange={(e) => setWord(e.target.value)} placeholder="単語・表現（例: ballpark figure）" />
        <input value={context} onChange={(e) => setContext(e.target.value)} placeholder="どこで出会ったか・メモ（なくてもOK）" />
        <button className="primary-btn" onClick={add} disabled={!word.trim()}>
          足す
        </button>
      </div>
      <ul className="memo-list">
        {(all ? list : list.slice(0, 10)).map((m) => (
          <li key={m.id}>
            <span className="memo-src">{m.kind === 'phrase' ? '🧩' : m.source === 'listening' ? '📕' : '📝'}</span>
            <strong>{m.word}</strong>
            {m.context && <span className="muted small"> {m.context}</span>}
            <button
              className="chip-x"
              aria-label="消す"
              onClick={() => {
                setMemos((prev) => prev.filter((x) => x.id !== m.id))
                scheduleSync()
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      {!all && list.length > 10 && (
        <button className="sub-btn" onClick={() => setAll(true)}>
          もっと見る（{list.length - 10}）
        </button>
      )}
    </section>
  )
}


/** 選んだ語のまとまりの数（隣り合った語は 1 つの表現） */
const groups = (picked: Set<number>) => [...picked].filter((i) => !picked.has(i - 1)).length

type Pick = 'unknown' | 'phrase'

/** 単語メモに入る数（知らない単語のまとまり ＋ 言い回し 1 つ） */
const memoCount = (reasons: Set<Reason>, picks: Record<Pick, Set<number>>) =>
  (reasons.has('unknown') ? groups(picks.unknown) : 0) + (reasons.has('phrase') && picks.phrase.size ? 1 : 0)
