import { useEffect, useState } from 'react'
import { refreshRemoteDrills } from '../lib/remoteDrills'

/** 新しいドリルやアプリの更新が公開されたか、確かめる間隔 */
const CHECK_EVERY = 5 * 60 * 1000

/** 今のページが読み込んでいる JS のファイル名（ビルドごとに変わる） */
const scriptOf = (html: string) => html.match(/assets\/index-[\w-]+\.js/)?.[0]
const current = () => scriptOf(document.documentElement.outerHTML)

/**
 * 開いたままのアプリに、新しい版か新しいドリル（非公開リポジトリの drills/）が届いたかどうか。
 * 開いたとき・アプリに戻ってきたとき・5 分ごとに確かめる
 */
export function useNewVersion() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      if (await refreshRemoteDrills()) setReady(true)
      if (!import.meta.env.PROD) return
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}?check=${Date.now()}`, { cache: 'no-store' })
        const latest = scriptOf(await res.text())
        if (latest && current() && latest !== current()) setReady(true)
      } catch {
        // 電波がないときは何もしない
      }
    }
    void check()
    const timer = window.setInterval(check, CHECK_EVERY)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return ready
}
