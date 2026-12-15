import type { Drill } from '../types'
import { parseDrill } from '../lib/drill'
import { listenedIds, loadRemoteDrills } from '../lib/remoteDrills'

/**
 * ドリルの MD（新しい日付が先頭）。和訳がなく問題が作れないものは出さない
 * - 非公開リポジトリ eisakubun-data の drills/ から読んでこの端末に保存した分（lib/remoteDrills）
 * - 移る前からアプリに入っている content/drills/*.md（同じ名前なら非公開リポジトリのほう）
 */
const bundled = import.meta.glob<string>('/content/drills/*.md', { query: '?raw', import: 'default', eager: true })
const remote = loadRemoteDrills()
const files: Record<string, string> = {
  ...Object.fromEntries(Object.entries(bundled).map(([path, md]) => [path.split('/').pop()!.replace(/\.md$/, ''), md])),
  ...remote,
}

const ALL_DRILLS: Drill[] = Object.entries(files)
  .map(([name, md]) => parseDrill(name, md))
  .filter((d) => d.problems.length > 0)
  .sort((a, b) => b.name.localeCompare(a.name))

/** 英作文で解いた記録（開いたとき） */
const answerLogs = (() => {
  try {
    return JSON.parse(localStorage.getItem('sakubun.drill.logs') ?? '[]') as { problemId: string; at: string }[]
  } catch {
    return []
  }
})()
const answered = new Set(answerLogs.map((l) => l.problemId))
/** 今日解いた問題 */
const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
const today = ymd(new Date())
const answeredToday = new Set(answerLogs.filter((l) => ymd(new Date(l.at)) === today).map((l) => l.problemId))
const heard = listenedIds()
/** 英作文に出せる: 聞き取りで全部聞き終わった（または英作文でもう解き始めている） */
const ready = (d: Drill) => d.problems.every((p) => heard.has(p.id)) || d.problems.some((p) => answered.has(p.id))
/** 英作文で全部解き終わった（間違えた問題は苦手ノートに残る） */
const finished = (d: Drill) => d.problems.every((p) => answered.has(p.id))

/** 英作文に出すドリル（古いものから）。全部解き終わったドリルは出さない。結果は成績表に、間違えた問題は苦手ノートに残る */
export const DRILLS = ALL_DRILLS.filter((d) => ready(d) && !finished(d)).reverse()
/**
 * 英作文で全部解き終わったドリル（新しいものから）。✅ として出す（達成感のため。選べない）
 * 毎朝のドリル作りで消えるまでのものと、アプリに入っている古いドリルは今日解き終えたものだけ
 */
export const DONE_DRILLS = ALL_DRILLS.filter(
  (d) => finished(d) && (d.name in remote || d.problems.some((p) => answeredToday.has(p.id))),
)
/** まだ聞き取りで聞き終わっていないドリルの数（聞き終わると英作文に出る） */
export const LISTENING_DRILLS = ALL_DRILLS.filter((d) => !ready(d)).length
export const PROBLEMS = DRILLS.flatMap((d) => d.problems)
/** まだファイルが残っている問題すべて（出題しないドリルの分も、苦手ノート・記録のために引けるように） */
export const ALL_PROBLEMS = ALL_DRILLS.flatMap((d) => d.problems)
