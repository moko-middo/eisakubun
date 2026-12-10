import type { Problem } from '../types'

/**
 * 聞き取り。ドリルの英文を 1 文ずつ聞いて、聞き取れたかを自分で判定する
 * - ok: 聞き取れた
 * - unknown: 知らない単語があった（その単語は単語メモへ）
 * - sound: 単語は全部知っているのに聞き取れなかった（聞き取れなかったところを残す）
 * 最後の判定が ok でない文は「聞き取り苦手」に入り、ok になるまで出る。
 * 文の中身も記録に残すので、ドリルのファイルが消えても復習できる
 */
export type ListenResult = 'ok' | 'unknown' | 'sound'

export interface ListenLog {
  problemId: string
  at: string
  result: ListenResult
  /** unknown: 知らなかった単語 / sound: 聞き取れなかったところ */
  words?: string[]
  text: string
  ja: string
  tag: string
}

/** 単語メモ（あとで毎朝のドリル作りに使う） */
export interface WordMemo {
  id: string
  word: string
  at: string
  /** listening: 聞き取りで知らなかった単語 / memo: 自分で足した単語 */
  source: 'listening' | 'memo'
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

/** リピート用の間（秒）。1 語 0.55 秒、最低 4 秒 */
export const repeatPause = (text: string) => Math.max(4, text.split(/\s+/).length * 0.55)

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
