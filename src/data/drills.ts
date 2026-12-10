import type { Drill } from '../types'
import { parseDrill } from '../lib/drill'
import { loadRemoteDrills } from '../lib/remoteDrills'

/**
 * ドリルの MD（新しい日付が先頭）。和訳がなく問題が作れないものは出さない
 * - 非公開リポジトリ eisakubun-data の drills/ から読んでこの端末に保存した分（lib/remoteDrills）
 * - 移る前からアプリに入っている content/drills/*.md（同じ名前なら非公開リポジトリのほう）
 */
const bundled = import.meta.glob<string>('/content/drills/*.md', { query: '?raw', import: 'default', eager: true })
const files: Record<string, string> = {
  ...Object.fromEntries(Object.entries(bundled).map(([path, md]) => [path.split('/').pop()!.replace(/\.md$/, ''), md])),
  ...loadRemoteDrills(),
}

const ALL_DRILLS: Drill[] = Object.entries(files)
  .map(([name, md]) => parseDrill(name, md))
  .filter((d) => d.problems.length > 0)
  .sort((a, b) => b.name.localeCompare(a.name))

/** アプリに出すドリルの数（新しいものから）。古いドリルの結果は成績表に、間違えた問題は苦手ノートに残る */
export const ACTIVE_DRILLS = 3

export const DRILLS = ALL_DRILLS.slice(0, ACTIVE_DRILLS)
export const PROBLEMS = DRILLS.flatMap((d) => d.problems)
/** まだファイルが残っている問題すべて（出題しないドリルの分も、苦手ノート・記録のために引けるように） */
export const ALL_PROBLEMS = ALL_DRILLS.flatMap((d) => d.problems)
