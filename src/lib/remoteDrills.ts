/**
 * 毎日のドリル（MD）は、非公開リポジトリ moko-middo/eisakubun-data の drills/ に置いてある。
 * 同期の鍵で読み、この端末に保存しておく（電波がないときも、保存した分で解ける）。
 * 聞き取りドリル（moko-middo/listening）も同じ場所を読む。
 */

const OWNER = 'moko-middo'
const REPO = 'eisakubun-data'
const DIR = 'drills'
const CACHE_KEY = 'sakubun.drills.remote'
const TOKEN_KEY = 'eisakubun.sync'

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
    return changed
  } catch {
    return false
  }
}
