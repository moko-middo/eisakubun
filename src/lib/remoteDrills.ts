/**
 * 毎日のドリル（MD）は、非公開リポジトリ moko-middo/eisakubun-data の drills/ に置いてある。
 * 同期の鍵で読み、この端末に保存しておく（電波がないときも、保存した分で解ける）。
 * 聞き取りドリル（moko-middo/listening）も同じ場所を読む。
 *
 * 英作文に出すのは、聞き取りドリルで 20 文全部聞き終わったドリル（流れ: 毎朝届く → 聞き取り → 英作文 → 消える）。
 * 聞いた文は、この端末の聞き取りドリルの記録（listening.logs）と、eisakubun-data の listening.json の両方から見る。
 */
import { parseDrill } from './drill'

const OWNER = 'moko-middo'
const REPO = 'eisakubun-data'
const DIR = 'drills'
const CACHE_KEY = 'sakubun.drills.remote'
const TOKEN_KEY = 'eisakubun.sync'
const HEARD_KEY = 'sakubun.listening.heard'
const LISTENING_LOGS = 'listening.logs'

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback
  } catch {
    return fallback
  }
}

/** 聞き取りドリルで聞いた問題（ドリル名-番号） */
export function listenedIds(): Set<string> {
  const local = readJson<{ problemId?: string }[]>(LISTENING_LOGS, []).map((l) => String(l.problemId))
  return new Set([...readJson<string[]>(HEARD_KEY, []), ...local])
}

/** 聞き取りで全部聞き終わったドリルの名前（保存してあるドリルのうち） */
function heardDrills(cache: Cache, heard: Set<string>): string[] {
  return Object.entries(cache)
    .filter(([name, f]) => {
      const ps = parseDrill(name, f.md).problems
      return ps.length > 0 && ps.every((p) => heard.has(p.id))
    })
    .map(([name]) => name)
    .sort()
}

/** eisakubun-data の listening.json から、聞いた問題を読んで保存する */
async function refreshHeard(headers: Record<string, string>): Promise<void> {
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/contents/listening.json`, {
    headers: { ...headers, Accept: 'application/vnd.github.raw' },
    cache: 'no-store',
  })
  if (!r.ok) return
  const body = (await r.json()) as { data?: Record<string, { problemId?: string }[]> }
  const ids = [...new Set((body.data?.[LISTENING_LOGS] ?? []).map((l) => String(l.problemId)))]
  localStorage.setItem(HEARD_KEY, JSON.stringify(ids))
}

/** ファイル名（拡張子なし）→ { sha, md } */
type Cache = Record<string, { sha: string; md: string }>

export function loadRemoteDrills(): Record<string, string> {
  try {
    const cache: Cache = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')
    return Object.fromEntries(Object.entries(cache).map(([name, f]) => [name, f.md]))
  } catch {
    return {}
  }
}

const token = (): string | undefined => {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null')?.token
  } catch {
    return undefined
  }
}

/**
 * GitHub の drills/ を読み、この端末の保存と違えば保存しなおす。
 * 変わったら true（画面に「新しいドリルが届きました」を出す）。鍵がない・電波がないときは false
 */
export async function refreshRemoteDrills(): Promise<boolean> {
  const t = token()
  if (!t) return false
  const headers = { Authorization: `Bearer ${t}`, 'X-GitHub-Api-Version': '2022-11-28' }
  const api = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${DIR}`
  try {
    const res = await fetch(api, { headers: { ...headers, Accept: 'application/vnd.github+json' }, cache: 'no-store' })
    if (!res.ok) return false
    const list = (await res.json()) as { name: string; sha: string; type: string }[]
    const old: Cache = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')
    const next: Cache = {}
    for (const f of list) {
      if (f.type !== 'file' || !f.name.endsWith('.md')) continue
      const name = f.name.replace(/\.md$/, '')
      if (old[name]?.sha === f.sha) {
        next[name] = old[name]
        continue
      }
      const r = await fetch(`${api}/${encodeURIComponent(f.name)}`, {
        headers: { ...headers, Accept: 'application/vnd.github.raw' },
        cache: 'no-store',
      })
      if (!r.ok) return false
      next[name] = { sha: f.sha, md: await r.text() }
    }
    const changed = JSON.stringify(Object.keys(next).sort().map((k) => [k, next[k].sha])) !==
      JSON.stringify(Object.keys(old).sort().map((k) => [k, old[k].sha]))
    if (changed) localStorage.setItem(CACHE_KEY, JSON.stringify(next))
    // 聞き取りで聞き終わったドリルが増えたら、英作文に出せるドリルが増える
    const before = heardDrills(next, listenedIds())
    await refreshHeard(headers).catch(() => undefined)
    const after = heardDrills(next, listenedIds())
    return changed || JSON.stringify(before) !== JSON.stringify(after)
  } catch {
    return false
  }
}
