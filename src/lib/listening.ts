import type { Problem } from '../types'

/**
 * 聞き取り。ドリルの英文を 1 文ずつ聞いて、どこまで届いたか・何で引っかかったかを自分で記録する
 * - level（どこまで届いたか）: sound 音 → gist 大意 → detail 詳細 → image 映像（＝完璧）
 * - reasons（何で引っかかったか、いくつでも）: unknown 知らない単語 / phrase 言い回し（組み合わせがピンと来ない） / sound 音が取れない / thing モノのイメージがない / culture 文化のイメージがない
 * - replays: 文字を見る前に「もう一度聞く」を押した回数
 * 映像まで届いて、聞き返しが 0 回なら卒業。そうでない文は「聞き取り苦手」に入る。
 * 文の中身も記録に残すので、ドリルのファイルが消えても復習できる
 */
export type Level = 'sound' | 'gist' | 'detail' | 'image'
export type Reason = 'unknown' | 'phrase' | 'sound' | 'thing' | 'culture'
/** 以前の版の判定（読み込みのためだけに残す） */
type OldResult = 'ok' | 'guess' | 'slow' | 'unknown' | 'sound'

export interface ListenLog {
  problemId: string
  at: string
  level?: Level
  reasons?: Reason[]
  replays?: number
  /** 知らなかった単語 */
  words?: string[] // 選んだ語（📕 知らない単語のほか、👂 音・🧺 モノ・🇬🇧 文化でも）
  /** ピンと来なかった言い回し（cough … clear up） */
  phrase?: string
  /** 以前の版の判定 */
  result?: OldResult
  text: string
  ja: string
  tag: string
}

export const LEVELS: { id: Level; label: string; hint: string }[] = [
  { id: 'sound', label: '🔈 音', hint: '単語は聞こえた' },
  { id: 'gist', label: '💬 大意', hint: '何の話かは分かった' },
  { id: 'detail', label: '🔍 詳細', hint: '誰が何をどうしたかまで' },
  { id: 'image', label: '🎬 映像', hint: '場面が絵として浮かんだ' },
]
export const REASONS: { id: Reason; label: string }[] = [
  { id: 'unknown', label: '📕 知らない単語' },
  { id: 'phrase', label: '🧩 言い回し' },
  { id: 'sound', label: '👂 音が取れない' },
  { id: 'thing', label: '🧺 モノのイメージがない' },
  { id: 'culture', label: '🇬🇧 文化のイメージがない' },
]

/** 卒業したか（映像まで届いて、聞き返しなし） */
export const graduated = (l: ListenLog) => (l.level ? l.level === 'image' && !l.replays : l.result === 'ok')

/** 記録の中身を短く（前回の表示用） */
export function describe(l: ListenLog) {
  if (!l.level) {
    const old: Record<OldResult, string> = { ok: '🎯 完璧', guess: '🤔 推測あり', slow: '🔤 意味が遅れた', unknown: '📕 知らない単語', sound: '👂 聞き取れなかった' }
    return l.result ? old[l.result] : ''
  }
  const parts = [`${LEVELS.find((x) => x.id === l.level)!.label}まで`]
  if (l.replays) parts.push(`聞き返し${l.replays}回`)
  for (const r of l.reasons ?? []) parts.push(REASONS.find((x) => x.id === r)!.label)
  if (l.words?.length) parts.push(`（${l.words.join(' / ')}）`)
  if (l.phrase) parts.push(`（${l.phrase}）`)
  return parts.join('・')
}

/** 単語メモ（あとで毎朝のドリル作りに使う） */
export interface WordMemo {
  id: string
  word: string
  at: string
  /** listening: 聞き取りで知らなかった単語 / memo: 自分で足した単語 */
  source: 'listening' | 'memo'
  /** phrase: 単語は知っているのに組み合わせがピンと来なかった言い回し */
  kind?: 'phrase'
  /** 出会った文やメモ */
  context?: string
  ja?: string
}

export const sentenceOf = (p: Problem) => p.tokens.map((t) => (t.prefix ? `${t.prefix} ${t.display}` : t.display)).join(' ')

/** 文の各語（タップで選ぶ用）。句読点は外す */
export const wordsOf = (text: string) =>
  text
    .split(/\s+/)
    .map((w) => w.replace(/^[^\w£$€']+|[^\w']+$/g, ''))
    .filter(Boolean)

/** 文ごとの最後の判定 */
export function latest(logs: ListenLog[]): Map<string, ListenLog> {
  const map = new Map<string, ListenLog>()
  for (const l of [...logs].sort((a, b) => a.at.localeCompare(b.at))) map.set(l.problemId, l)
  return map
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
