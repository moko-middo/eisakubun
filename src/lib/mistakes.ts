import { callGemini } from './gemini'
import type { AnswerLog, Problem } from '../types'

/**
 * ✍️ 間違いのくせ（分析タブ）
 * 間違えたときの自分の答えと模範解答を Gemini に見てもらい、間違いの種類ごとにまとめる。結果はこの端末に保存する
 */
export const MISTAKES = 'sakubun.mistakes'
/** 分析できる最低の件数 */
export const MIN_ITEMS = 5
/** 一度に見てもらう件数（新しいものから） */
const MAX_ITEMS = 60

export interface MistakePattern {
  name: string
  count: number
  examples: { mine: string; model: string }[]
  tip: string
}
export interface MistakeAnalysis {
  at: string
  n: number
  summary: string
  patterns: MistakePattern[]
}
export interface MistakeItem {
  at: string
  ja: string
  mine: string
  model: string
}

export const modelAnswer = (p: Problem) => p.tokens.map((t) => (t.prefix ? `${t.prefix} ${t.display}` : t.display)).join(' ')

/** 間違えた答え（答えを残すようになってからの分。「これも正解」にしたものは入らない） */
export function mistakeItems(logs: AnswerLog[], lookup: Map<string, Problem>, all = false): MistakeItem[] {
  const items = [...logs]
    .filter((l) => !l.correct && l.answer && lookup.has(l.problemId))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((l) => {
      const p = lookup.get(l.problemId)!
      return { at: l.at, ja: p.ja, mine: l.answer!, model: modelAnswer(p) }
    })
  return all ? items : items.slice(0, MAX_ITEMS)
}

const parse = (text: string): Omit<MistakeAnalysis, 'at' | 'n'> => {
  const body = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  const json = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1))
  return {
    summary: String(json.summary ?? ''),
    patterns: (json.patterns ?? []).map((p: Partial<MistakePattern>) => ({
      name: String(p.name ?? ''),
      count: Number(p.count ?? 0),
      examples: (p.examples ?? []).slice(0, 3).map((e) => ({ mine: String(e.mine ?? ''), model: String(e.model ?? '') })),
      tip: String(p.tip ?? ''),
    })),
  }
}

export async function analyzeMistakes(items: MistakeItem[]): Promise<MistakeAnalysis> {
  const list = items.map((x, i) => `${i + 1}. 日本語: ${x.ja}\n   学習者: ${x.mine}\n   模範: ${x.model}`).join('\n')
  const text = await callGemini(`あなたはイギリス在住の日本人向けの英語の先生です。
学習者はイギリス人との会議で話せるようになるために、日本語を見て英文を組み立てる練習をしています（語のカードを並べ、一部の語は自分で入力します）。
次は学習者が間違えた答えと、模範解答（イギリス英語）です。

${list}

間違いを種類ごと（例: 副詞・頻度の語の位置、前置詞、冠詞、句動詞の目的語の位置（put it off）、時制・完了形、疑問文・間接疑問の語順、
主語・動詞の一致、つづり、語の選び方 など）にまとめてください。日本人がつまずきやすい点を意識してください。
- 多いものから最大 5 つ。当てはまる記録がない種類は書かない
- name: 間違いの種類の名前（日本語で短く）
- count: 当てはまる記録の数
- examples: 上の記録から最大 3 つ（mine は学習者の答え、model は模範解答。そのまま書き写す）
- tip: 次に間違えないための、すぐ使える見分け方やルール（日本語で 1〜2 文）
- summary: 全体を見て、いま一番気をつけるとよいことを日本語で 1〜2 文

次の JSON だけを返してください（前後に何も書かない）。
{"summary": "...", "patterns": [{"name": "...", "count": 0, "examples": [{"mine": "...", "model": "..."}], "tip": "..."}]}`)
  return { at: new Date().toISOString(), n: items.length, ...parse(text) }
}
