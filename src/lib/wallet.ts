import type { AnswerLog } from '../types'
import { goalOn, localDate } from './habit'

/**
 * ごほうび貯金。解いた記録からかせいだお金を計算し、使ったお金・もらったボーナスは別に記録する。
 * 毎日 10 問（8 問正解）を 30 日続けると、PROGOS の受験料（10,000 円）ほどが貯まるように決めてある。
 */
export const EARN = {
  correct: 10,
  goal: 100,
  streakPerDay: 5,
  streakMax: 150,
  accuracy: 50,
  /** 目標を超えて 10 問ごと */
  extra: 50,
  /** 30 日連続ごと */
  month: 1000,
  /** 2 連続以上の正解ごと */
  comboEach: 5,
  /** 連続正解が 5 の倍数になるたび */
  combo: 30,
  /** 連続正解の自己ベストを更新したとき（5 連続以上、1 回の連続につき 1 回） */
  comboBest: 50,
  /** 苦手ノートを全部卒業した（0 問になった）とき。何度でも */
  noteClear: 100,
}
const COMBO_STEP = 5
const ACCURACY_LINE = 0.8
const MONTH = 30

export interface Line {
  label: string
  amount: number
}

export interface DayEarning {
  date: string
  count: number
  correct: number
  lines: Line[]
  total: number
}

function prevDate(date: string) {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() - 1)
  return localDate(d)
}

/** 日ごとにかせいだお金（古い日から） */
export interface ComboInfo {
  /** その答えのあとの連続正解の数 */
  combo: number
  /** その答えでもらった連続正解のボーナス */
  bonuses: Line[]
}

export const NOTE_CLEAR = '🎓 苦手ノート全卒業'

/** 解いた順に、連続正解の数とボーナス（苦手ノート全卒業のボーナスも）を計算する（記録の並びと同じ順で返す） */
export function combos(logs: AnswerLog[]): ComboInfo[] {
  const order = logs.map((l, i) => ({ l, i })).sort((a, b) => a.l.at.localeCompare(b.l.at) || a.i - b.i)
  const out: ComboInfo[] = new Array(logs.length)
  let combo = 0
  let best = 0
  let target = COMBO_STEP // この連続で自己ベスト更新になる数
  const notes = new Set<string>() // まだ卒業していない苦手ノートの問題
  for (const { l, i } of order) {
    const bonuses: Line[] = []
    if (!l.correct) notes.add(l.problemId)
    else if (notes.delete(l.problemId) && notes.size === 0)
      bonuses.push({ label: NOTE_CLEAR, amount: EARN.noteClear })
    if (l.correct) {
      combo++
      if (combo >= 2) bonuses.push({ label: `🔥 ${combo}連続`, amount: EARN.comboEach })
      if (combo % COMBO_STEP === 0) bonuses.push({ label: `🔥 ${combo}連続ボーナス`, amount: EARN.combo })
      if (combo === target) bonuses.push({ label: `🏆 自己ベスト更新（${combo}連続）`, amount: EARN.comboBest })
      best = Math.max(best, combo)
    } else {
      combo = 0
      target = Math.max(best + 1, COMBO_STEP)
    }
    out[i] = { combo, bonuses }
  }
  return out
}

export function earnings(logs: AnswerLog[], goal: number): DayEarning[] {
  const comboByDay = new Map<string, Line[]>()
  combos(logs).forEach((c, i) => {
    if (!c.bonuses.length) return
    const day = localDate(new Date(logs[i].at))
    comboByDay.set(day, [...(comboByDay.get(day) ?? []), ...c.bonuses])
  })
  const byDay = new Map<string, { count: number; correct: number }>()
  for (const l of logs) {
    const day = localDate(new Date(l.at))
    const d = byDay.get(day) ?? { count: 0, correct: 0 }
    d.count++
    if (l.correct) d.correct++
    byDay.set(day, d)
  }
  const days: DayEarning[] = []
  let streak = 0
  let lastGoalDay = ''
  for (const date of [...byDay.keys()].sort()) {
    const { count, correct } = byDay.get(date)!
    const lines: Line[] = []
    if (correct) lines.push({ label: `正解 ${correct}問`, amount: correct * EARN.correct })
    const g = goalOn(date, goal)
    if (count >= g) {
      streak = lastGoalDay === prevDate(date) ? streak + 1 : 1
      lastGoalDay = date
      lines.push({ label: '今日の目標達成', amount: EARN.goal })
      lines.push({ label: `${streak}日連続ボーナス`, amount: Math.min(EARN.streakPerDay * streak, EARN.streakMax) })
      if (correct / count >= ACCURACY_LINE)
        lines.push({ label: `正答率 ${Math.round((correct / count) * 100)}%`, amount: EARN.accuracy })
      const extra = Math.floor((count - g) / 10)
      if (extra > 0) lines.push({ label: `たくさんやった（+${extra * 10}問）`, amount: extra * EARN.extra })
      if (streak % MONTH === 0) lines.push({ label: `🎉 ${streak}日連続達成`, amount: EARN.month })
    }
    // 連続正解のボーナスは、種類ごとにまとめて 1 行に（自己ベスト更新は 1 回ずつ）
    const comboLines = comboByDay.get(date) ?? []
    const each = comboLines.filter((x) => /^🔥 \d+連続$/.test(x.label))
    const steps = comboLines.filter((x) => x.label.includes('連続ボーナス'))
    if (each.length) lines.push({ label: `連続正解（${each.length}回）`, amount: each.length * EARN.comboEach })
    if (steps.length) lines.push({ label: `連続正解ボーナス（${steps.length}回）`, amount: steps.length * EARN.combo })
    const clears = comboLines.filter((x) => x.label === NOTE_CLEAR)
    lines.push(...comboLines.filter((x) => !each.includes(x) && !steps.includes(x) && !clears.includes(x)))
    if (clears.length)
      lines.push({ label: clears.length > 1 ? `${NOTE_CLEAR}（${clears.length}回）` : NOTE_CLEAR, amount: clears.length * EARN.noteClear })
    days.push({ date, count, correct, lines, total: lines.reduce((s, x) => s + x.amount, 0) })
  }
  return days
}

// ── 使ったお金・ボーナス ─────────────────────────

export interface Reward {
  id: string
  name: string
  price: number
}

export interface Entry {
  id: string
  at: string
  label: string
  /** 使ったらマイナス、ボーナスはプラス */
  amount: number
  /** 自分へのごほうびを受け取ったときの満足度（★1〜5）とひとこと */
  reward?: { stars?: number; comment?: string }
}

export const PROGOS_PRICE = 10000
export const LEVELS = ['Pre-A1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export type Level = (typeof LEVELS)[number]

/** PROGOS の結果によるボーナス（どれも受験料より多い） */
export function progosBonus(result: Level, last: Level, best: Level): { amount: number; label: string } {
  const r = LEVELS.indexOf(result)
  if (r >= LEVELS.indexOf('B2') && LEVELS.indexOf(best) < LEVELS.indexOf('B2'))
    return { amount: 20000, label: `PROGOS ${result}（初の B2 以上！）` }
  if (r > LEVELS.indexOf(last)) return { amount: 15000, label: `PROGOS ${result}（${last} からレベルアップ）` }
  if (r === LEVELS.indexOf(last)) return { amount: 12000, label: `PROGOS ${result}（レベル維持）` }
  return { amount: 11000, label: `PROGOS ${result}（受験ボーナス）` }
}

export const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`

// ── かせいだ記録（お財布アプリ moko-middo/wallet が eisakubun-data から読む） ──

/**
 * ほかのアプリ（speaking など）と共通の形。
 * id は日付から決まる（day:2026-12-07）。amount は detail の合計（円）
 */
export interface Earning {
  id: string
  at: string
  label: string
  amount: number
  detail: Line[]
}

/** 解いた記録から、日ごとのかせいだ記録を作る */
export function earningLedger(logs: AnswerLog[], goal: number): Earning[] {
  return earnings(logs, goal)
    .filter((d) => d.total > 0)
    .map((d) => ({
      id: `day:${d.date}`,
      at: new Date(`${d.date}T23:59:59`).toISOString(),
      label: `✏️ ${d.count}問解いた`,
      amount: d.total,
      detail: d.lines,
    }))
}
