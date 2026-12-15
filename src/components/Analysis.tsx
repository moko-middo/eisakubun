import { useState } from 'react'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { GeminiError } from '../lib/gemini'
import { analyzeMistakes, MIN_ITEMS, MISTAKES, mistakeItems, type MistakeAnalysis } from '../lib/mistakes'
import type { AnswerLog, Problem } from '../types'

const md = (iso: string) => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 分析タブ: 次に何をすれば伸びるかが分かるもの */
export function Analysis({ logs, lookup }: { logs: AnswerLog[]; lookup: Map<string, Problem> }) {
  const [result, setResult] = useLocalStorage<MistakeAnalysis | null>(MISTAKES, null)
  const [state, setState] = useState<'idle' | 'busy' | string>('idle')
  const items = mistakeItems(logs, lookup)
  // 前の分析のあとに間違えたもの
  const fresh = result ? mistakeItems(logs, lookup, true).filter((x) => x.at > result.at).length : items.length

  const run = async () => {
    setState('busy')
    try {
      setResult(await analyzeMistakes(items))
      setState('idle')
    } catch (e) {
      setState(e instanceof GeminiError ? e.message : `分析できませんでした（${String(e)}）`)
    }
  }

  return (
    <section className="mistakes">
      <h3 className="section-title">✍️ 間違いのくせ</h3>
      <p className="muted small">
        間違えたときの自分の答えと模範解答をくらべて、間違いの種類ごとにまとめます（Gemini）。語順や前置詞など、自分のくせが分かると、話すときにも気をつけられます。
      </p>

      {items.length < MIN_ITEMS ? (
        <p className="muted small">
          間違えた答えがあと {MIN_ITEMS - items.length} 問たまると分析できます（12/15 から答えを残すようになりました）。
        </p>
      ) : (
        <button className="primary-btn" onClick={() => void run()} disabled={state === 'busy'}>
          {state === 'busy' ? '分析しています…' : result ? (fresh ? `分析し直す（新しく ${fresh} 問）` : '分析し直す') : `分析する（${items.length} 問から）`}
        </button>
      )}
      {state !== 'idle' && state !== 'busy' && <p className="small mistakes-error">{state}</p>}

      {result && (
        <>
          <p className="muted small">
            {md(result.at)} に {result.n} 問から分析
          </p>
          {result.summary && <p className="mistakes-summary">💡 {result.summary}</p>}
          <ol className="mistakes-list">
            {result.patterns.map((p, i) => (
              <li key={i}>
                <div className="mistakes-row">
                  <strong>{p.name}</strong>
                  <span className="muted small">{p.count}問</span>
                </div>
                <ul className="mistakes-examples small">
                  {p.examples.map((e, j) => (
                    <li key={j}>
                      <p>❌ {e.mine}</p>
                      <p>⭕ {e.model}</p>
                    </li>
                  ))}
                </ul>
                {p.tip && <p className="small">👉 {p.tip}</p>}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
