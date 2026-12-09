import type { AnswerLog } from '../types'

/**
 * 「これも正解」ボタンで正解にした答え。解いた記録そのものは書きかえず、別の一覧に残す
 * （同期のときに、ほかの端末の書きかえていない記録で上書きされないように）
 */
export interface Override {
  /** 正解にした記録（problemId|at） */
  id: string
  at: string
}

export const logId = (l: AnswerLog) => `${l.problemId}|${l.at}`

/** 「これも正解」にした答えを正解として扱った記録 */
export function applyOverrides(logs: AnswerLog[], overrides: Override[]): AnswerLog[] {
  if (overrides.length === 0) return logs
  const ids = new Set(overrides.map((o) => o.id))
  return logs.map((l) => (!l.correct && ids.has(logId(l)) ? { ...l, correct: true } : l))
}
