import { useEffect, useMemo, useState } from 'react'
import { DRILLS } from '../data/drills'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { latest, newId, repeatPause, sentenceOf, wordsOf, type ListenLog, type ListenResult, type WordMemo } from '../lib/listening'
import { speak, stopSpeaking } from '../lib/speech'
import { scheduleSync } from '../lib/sync'

const WEAK = '👂 聞き取り苦手'
const RATES = [0.8, 0.9, 1, 1.2]

interface Item {
  id: string
  text: string
  ja: string
  tag: string
  note?: string
  /** 聞き取り苦手の復習のときは、前回の判定 */
  prev?: ListenLog
}

const MARK: Record<ListenResult, string> = { ok: '✅ 聞き取れた', unknown: '📕 知らない単語', sound: '👂 知っているのに聞き取れなかった' }

/** 聞き取りタブ: ドリルの英文を 1 文ずつ聞いて、聞き取れたかを自分で判定する */
export function Listening() {
  const [logs, setLogs] = useLocalStorage<ListenLog[]>('sakubun.listen.logs', [])
  const [memos, setMemos] = useLocalStorage<WordMemo[]>('sakubun.words', [])
  const [rate, setRate] = useLocalStorage('sakubun.listen.rate', 1)
  const [repeat, setRepeat] = useLocalStorage('sakubun.listen.repeat', true)
  const [filter, setFilter] = useState(DRILLS[0]?.label ?? WEAK)
  // この回にもう出した文（聞き取り苦手は、判定が ok になるまで残るので、ひと回りずつ出す）
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState<'listen' | 'reveal' | 'unknown' | 'sound'>('listen')
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [pause, setPause] = useState<{ key: number; seconds: number } | null>(null)
  const [count, setCount] = useState(0) // 何文目か（声を替えるため）

  const last = useMemo(() => latest(logs), [logs])
  const weak = [...last.values()].filter((l) => l.result !== 'ok')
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

  const play = (item = current) => {
    if (!item) return
    setPause(null)
    speak(item.text, {
      rate,
      voice: count,
      onEnd: () => {
        if (repeat) setPause({ key: Date.now(), seconds: repeatPause(item.text) / rate })
      },
    })
  }

  // 新しい文になったら、すぐに読み上げる
  useEffect(() => {
    setPhase('listen')
    setPicked(new Set())
    setPause(null)
    if (current) {
      const t = window.setTimeout(() => play(current), 300)
      return () => window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, count])

  useEffect(() => {
    if (!pause) return
    const t = window.setTimeout(() => setPause(null), pause.seconds * 1000)
    return () => window.clearTimeout(t)
  }, [pause])

  useEffect(() => () => stopSpeaking(), [])

  const choose = (f: string) => {
    stopSpeaking()
    setFilter(f)
    setSeen(new Set())
  }

  const record = (result: ListenResult) => {
    if (!current) return
    const words = wordsOf(current.text)
    // 隣り合った語は 1 つの表現にまとめる（sort + it + out → sort it out）
    const chosen: string[] = []
    let prev = -2
    for (const i of [...picked].sort((a, b) => a - b)) {
      if (i === prev + 1) chosen[chosen.length - 1] += ` ${words[i]}`
      else chosen.push(words[i])
      prev = i
    }
    const log: ListenLog = {
      problemId: current.id,
      at: new Date().toISOString(),
      result,
      ...(chosen.length ? { words: chosen } : {}),
      text: current.text,
      ja: current.ja,
      tag: current.tag,
    }
    setLogs((prev) => [...prev, log])
    if (result === 'unknown' && chosen.length) {
      setMemos((prev) => {
        const have = new Set(prev.map((m) => m.word.toLowerCase()))
        const add = chosen
          .filter((w, i) => !have.has(w.toLowerCase()) && chosen.findIndex((x) => x.toLowerCase() === w.toLowerCase()) === i)
          .map((w) => ({ id: newId(), word: w, at: log.at, source: 'listening' as const, context: current.text, ja: current.ja }))
        return [...prev, ...add]
      })
    }
    scheduleSync()
    stopSpeaking()
    setSeen((s) => new Set([...s, current.id]))
    setCount((c) => c + 1)
  }

  const toggle = (i: number) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(i)) n.delete(i)
      else n.add(i)
      return n
    })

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
        {filter === WEAK && <p className="muted small review-note">聞き取れなかった文の復習中。「✅ 聞き取れた」で卒業します。</p>}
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
            <label className="listen-repeat">
              <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> 聞いたあとにリピートの間
            </label>
          </div>
          {pause && (
            <div className="repeat-pause">
              <span>🗣 声に出してリピート</span>
              <i key={pause.key} style={{ animationDuration: `${pause.seconds}s` }} />
            </div>
          )}

          {current.prev && phase === 'listen' && (
            <p className="muted small">
              前回：{MARK[current.prev.result]}
              {current.prev.words?.length ? `（${current.prev.words.join(' / ')}）` : ''}
            </p>
          )}

          {phase === 'listen' ? (
            <button className="primary-btn next" onClick={() => setPhase('reveal')}>
              文字を見る
            </button>
          ) : (
            <>
              {phase !== 'reveal' && (
                <p className="listen-pick-note">
                  {phase === 'unknown'
                    ? '📕 知らなかった単語をタップしてください（続けて選ぶと 1 つの表現になります）'
                    : '👂 聞き取れなかったところをタップしてください'}
                </p>
              )}
              <p className="listen-text">
                {words.map((w, i) =>
                  phase === 'reveal' ? (
                    <span key={i}>{w} </span>
                  ) : (
                    <button key={i} className={`listen-word${picked.has(i) ? ' picked' : ''}`} onClick={() => toggle(i)}>
                      {w}
                    </button>
                  ),
                )}
              </p>
              <p className="listen-ja">{current.ja}</p>
              {current.note && <p className="note">{current.note}</p>}

              {phase === 'reveal' ? (
                <div className="judge">
                  <button className="judge-btn ok" onClick={() => record('ok')}>
                    ✅ 聞き取れた
                  </button>
                  <button className="judge-btn" onClick={() => setPhase('unknown')}>
                    📕 知らない単語があった
                  </button>
                  <button className="judge-btn" onClick={() => setPhase('sound')}>
                    👂 知っているのに聞き取れなかった
                  </button>
                </div>
              ) : (
                <div className="judge">
                  <button className="primary-btn" onClick={() => record(phase)}>
                    記録して次へ{picked.size ? `（${picked.size}語）` : ''}
                  </button>
                  <button
                    className="sub-btn"
                    onClick={() => {
                      setPicked(new Set())
                      setPhase('reveal')
                    }}
                  >
                    戻る
                  </button>
                </div>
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
                  ? `🎉 今あるドリルは全部聞きました！聞き取れなかった${weak.length}文は「${WEAK}」で復習しましょう。`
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
            <span className="memo-src">{m.source === 'listening' ? '📕' : '📝'}</span>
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
