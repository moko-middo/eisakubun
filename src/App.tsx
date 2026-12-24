import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AnswerLog, Problem } from './types'
import { ALL_PROBLEMS, DONE_DRILLS, DRILLS, LISTENING_DRILLS, PROBLEMS } from './data/drills'
import { refreshGloss } from './lib/drill'
import { GRADUATE, metaOf, notebook, type DrillMeta, type Snapshot } from './lib/notebook'
import { useLocalStorage } from './hooks/useLocalStorage'
import { shuffle } from './lib/problem'
import { applyOverrides, logId, type Override } from './lib/overrides'
import { correctFeedback, daily, goalFeedback, holdForFanfare, localDate, wrongFeedback } from './lib/habit'
import { DailyBar } from './components/DailyBar'
import { Confetti } from './components/Confetti'
import { Practice } from './components/Practice'
import { Stats } from './components/Stats'
import { Analysis } from './components/Analysis'
import { useSyncConfig } from './components/SyncSettings'
import { useNewVersion } from './hooks/useNewVersion'
import { scheduleSync, syncNow } from './lib/sync'
import { Earnings } from './components/Earnings'
import { Settings } from './components/Settings'
import { combos, EARN, earnings, NOTE_CLEAR, yen } from './lib/wallet'

type Tab = 'practice' | 'analysis' | 'rewards' | 'stats' | 'settings' // rewards は💰ボタンから開くページ

const ALL = 'すべて'
const REVIEW = '苦手ノート'
/** 最初は英作文待ちの一番古いドリルを出す */
const NEWEST = DRILLS[0]?.label ?? ALL
/** 開いたときの出題範囲。英作文待ちのドリルがないときは苦手ノート */
const START = DRILLS.length ? NEWEST : REVIEW
/** ファイルが残っている問題。苦手ノートの問題は、ファイルが消えてもコピーから引く */
const FILE_PROBLEMS = new Map(ALL_PROBLEMS.map((p) => [p.id, p]))

/** 出題の進み具合。ブラウザに保存し、タブを切り替えたり開き直したりしても続きから出す */
interface Session {
  filter: string
  /** 出題順の問題 ID */
  ids: string[]
  /** 次に出す問題の位置（答え合わせした時点で進める） */
  index: number
  /** このセッションを始めたときの一番新しいドリル。新しいドリルが届いたらそちらに切り替える */
  newest: string
  /** 選んだ範囲を解き終えて「おすすめ」を足し始めた位置 */
  endlessFrom?: number
}

/** 足す問題の数 */
const BATCH = 10

/**
 * 選んだ範囲を解き終えたら、終わりにせずに足していく問題。
 * 間違えた問題 → まだ解いていない問題 → 前に解いてから時間がたった問題 の順に選ぶ（直前に出した問題は除く）
 */
function nextBatch(session: Session, logs: AnswerLog[], noteIds: Set<string>, lookup: Map<string, Problem>): string[] {
  const lastSeen = new Map<string, number>()
  for (const l of logs) lastSeen.set(l.problemId, Date.parse(l.at))
  const recent = new Set(session.ids.slice(-BATCH))
  // ドリルでは、まだ解いていない問題だけ（間違えた問題は苦手ノートに移るので、ドリルには出さない）
  // 苦手ノートの復習中は、苦手ノートの問題だけ（知らない問題を混ぜて苦手ノートを増やさない）
  const all =
    session.filter === REVIEW ? [...noteIds].map((id) => lookup.get(id)!) : PROBLEMS.filter((p) => !lastSeen.has(p.id))
  let pool = all.filter((p) => !recent.has(p.id))
  // 残りが少し前に出した苦手ノートの問題だけのときは、それをもう一度出す（卒業するまで）
  if (pool.length === 0) pool = all
  const rank = (p: Problem) => (noteIds.has(p.id) ? 0 : lastSeen.has(p.id) ? 2 : 1)
  const ordered = shuffle(pool).sort(
    (a, b) => rank(a) - rank(b) || (rank(a) === 2 ? lastSeen.get(a.id)! - lastSeen.get(b.id)! : 0),
  )
  return shuffle(ordered.slice(0, BATCH)).map((p) => p.id)
}

/**
 * 出してよい問題か。ドリルでは、まだ解いていない問題だけ（1 回解いたら、正解でも不正解でもドリルからは消える。
 * 間違えた問題は苦手ノートへ）。苦手ノートの復習中は、苦手ノートに入っている問題だけ
 */
const eligible = (filter: string, id: string, answered: Set<string>, noteIds: Set<string>) =>
  filter === REVIEW ? noteIds.has(id) : !answered.has(id)

const problemsFor = (f: string, noteIds: Set<string>, lookup: Map<string, Problem>, answered: Set<string> = new Set()) =>
  f === REVIEW
    ? [...noteIds].map((id) => lookup.get(id)!)
    : PROBLEMS.filter((p) => (f === ALL || p.tag === f) && eligible(f, p.id, answered, noteIds))

const newSession = (f: string, noteIds: Set<string>, lookup: Map<string, Problem>, answered?: Set<string>): Session => ({
  filter: f,
  ids: shuffle(problemsFor(f, noteIds, lookup, answered)).map((p) => p.id),
  index: 0,
  newest: NEWEST,
})

/** 保存しておいたセッションを今の問題に合わせる（新しいドリルが届いていたら、そのドリルから始める） */
function restore(saved: Session, lookup: Map<string, Problem>): Session {
  if (saved.filter === '間違えた問題') saved = { ...saved, filter: REVIEW } // 以前の名前
  if (saved.filter === ALL) saved = { ...saved, filter: START } // 「すべてのドリル」はなくした
  if (saved.ids.every((id) => lookup.has(id))) return saved
  // 消えた問題（MD が消えた・書き換わった）は飛ばす
  const done = saved.ids.slice(0, saved.index).filter((id) => lookup.has(id)).length
  const ids = saved.ids.filter((id) => lookup.has(id))
  return { ...saved, ids, index: done }
}

export default function App() {
  const [tab, setTab] = useState<Tab>('practice')
  const [rawLogs, setLogs] = useLocalStorage<AnswerLog[]>('sakubun.drill.logs', [])
  // 「これも正解」にした答えは正解として扱う
  const [overrides, setOverrides] = useLocalStorage<Override[]>('sakubun.overrides', [])
  const logs = useMemo(() => applyOverrides(rawLogs, overrides), [rawLogs, overrides])
  // 苦手ノートの問題のコピーと、成績表のためのドリルの情報
  const [snapshots, setSnapshots] = useLocalStorage<Snapshot[]>('sakubun.snapshots', [])
  const [drillMeta, setDrillMeta] = useLocalStorage<DrillMeta[]>('sakubun.drillMeta', [])
  const lookup = useMemo(
    () => new Map<string, Problem>([...snapshots.map((x) => [x.id, refreshGloss(x.problem)] as const), ...FILE_PROBLEMS]),
    [snapshots],
  )
  const status = useMemo(() => notebook(logs), [logs])
  const noteIds = new Set([...status].filter(([id, s]) => !s.graduated && lookup.has(id)).map(([id]) => id))
  // 出しているドリルの情報と、苦手ノートに入った問題の中身を覚えておく（ドリルのファイルが消えても残るように）
  useEffect(() => {
    const known = new Set(drillMeta.map((m) => m.name))
    const add = DRILLS.filter((d) => !known.has(d.name)).map(metaOf)
    if (add.length) setDrillMeta((prev) => [...prev, ...add])
  }, [drillMeta, setDrillMeta])
  useEffect(() => {
    const saved = new Set(snapshots.map((x) => x.id))
    const add = [...status.keys()]
      .filter((id) => !saved.has(id) && FILE_PROBLEMS.has(id))
      .map((id) => ({ id, at: new Date().toISOString(), problem: FILE_PROBLEMS.get(id)! }))
    if (add.length) setSnapshots((prev) => [...prev, ...add])
  }, [status, snapshots, setSnapshots])

  const [savedSession, setSession] = useLocalStorage<Session | null>('sakubun.drill.session', null)
  const answeredIds = useMemo(() => new Set(logs.map((l) => l.problemId)), [logs])
  // 初めて開いたときや新しいドリルが届いたときは、一番新しいドリルのまだ解いていない問題から始める。
  // 作った順番は保存されるまで同じものを使う（描き直すたびに並べ直さないように）
  const fresh = useRef<Session | null>(null)
  const session = useMemo(() => {
    if (!savedSession || savedSession.newest !== NEWEST) {
      fresh.current ??= newSession(START, noteIds, lookup, answeredIds)
      return fresh.current
    }
    return restore(savedSession, lookup)
    // noteIds・answeredIds は最初のセッションを作るときだけ使う
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSession, lookup])
  // 初めて開いたときや新しいドリルが届いたときに作ったセッションを保存する
  useEffect(() => {
    if (session !== savedSession) setSession(session)
  }, [session, savedSession, setSession])
  // 答え合わせ後、「次へ」を押すまで結果を見せておく問題
  const [reviewing, setReviewing] = useState<{
    problem: Problem
    position: string
    combo: number
    newBest: boolean
    badge?: string
    bonuses?: string[]
    /** 答え合わせの記録（「これも正解」で使う） */
    log?: AnswerLog
    /** 答える前から苦手ノートに入っていたか */
    inNote?: boolean
  } | null>(null)
  const [goal, setGoal] = useLocalStorage('sakubun.goal', 10)
  // 穴うめ（覚える語句のまわりだけ組み立てる）。オフにすると文全体を組み立てる
  const [fill, setFill] = useLocalStorage('sakubun.fill', true)
  // お財布（残高・ごほうび・PROGOS）はお財布アプリ（moko-middo/wallet）へ引っ越した。
  // 以前の記録（sakubun.wallet・sakubun.rewards・sakubun.progos）は、同期のファイルにそのまま残してある
  const [sound, setSound] = useLocalStorage('sakubun.sound', true)
  const [bestCombo, setBestCombo] = useLocalStorage('sakubun.bestCombo', 0)
  const sync = useSyncConfig()
  const updateReady = useNewVersion()

  // GitHub との同期: 開いたとき・電波が戻ったとき・アプリを離れたときにすぐ、記録が変わったら少し待ってから
  useEffect(() => {
    void syncNow()
    const onHide = () => document.visibilityState === 'hidden' && void syncNow()
    const onOnline = () => void syncNow()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('online', onOnline)
    }
  }, [])
  const syncedData = JSON.stringify([rawLogs.length, overrides.length, goal, bestCombo, snapshots.length, drillMeta.length])
  const firstData = useRef(syncedData)
  useEffect(() => {
    if (syncedData !== firstData.current) scheduleSync()
  }, [syncedData])
  const comboInfo = useMemo(() => combos(logs), [logs])
  // 自己ベストも記録から（ほかの端末で出した記録も含める）
  useEffect(() => {
    const best = Math.max(0, ...comboInfo.map((c) => c.combo))
    if (best > bestCombo) setBestCombo(best)
  }, [comboInfo, bestCombo, setBestCombo])
  const [celebrate, setCelebrate] = useState<null | 'goal' | 'clear'>(null)
  const celebrateTimer = useRef<number>(undefined)
  // 同じ問題が続けて出たときも Practice を作り直すための番号
  const [round, setRound] = useState(0)

  // 答え合わせのあと「次へ」を押すまでは、残りの数を減らさない（いま答え合わせした記録を除いて数える）
  const countLogs = useMemo(() => {
    const r = reviewing?.log
    return r ? logs.filter((l) => !(l.problemId === r.problemId && l.at === r.at)) : logs
  }, [logs, reviewing])
  const countAnswered = useMemo(() => new Set(countLogs.map((l) => l.problemId)), [countLogs])
  const countNotes = useMemo(() => {
    const st = notebook(countLogs)
    return new Set([...st].filter(([id, x]) => !x.graduated && lookup.has(id)).map(([id]) => id))
  }, [countLogs, lookup])
  const remaining = (tag: string) => PROBLEMS.filter((p) => p.tag === tag && eligible(tag, p.id, countAnswered, countNotes)).length

  const start = (f: string) => {
    setSession(newSession(f, noteIds, lookup, answeredIds))
    setReviewing(null)
    setRound((r) => r + 1)
  }

  const queue = session.ids.map((id) => lookup.get(id)!)
  const current = queue[session.index]
  const endless = session.endlessFrom !== undefined && session.index >= session.endlessFrom
  const position =
    session.filter === REVIEW
      ? `残り ${countNotes.size}問`
      : endless
        ? `おすすめ ${session.index - session.endlessFrom! + 1}問目`
        : `${session.index + 1} / ${session.endlessFrom ?? queue.length}`
  const shown = reviewing ?? (current && { problem: current, position, combo: 0, newBest: false })

  // ドリルは、選んだドリルを解き終えたらおしまい（ほかの日のドリルには勝手に進まない）。
  // 苦手ノートは、卒業するまで問題を足して続ける
  const allDone =
    !current && !reviewing && (session.filter !== REVIEW || nextBatch(session, logs, noteIds, lookup).length === 0)
  const others = DRILLS.filter((d) => d.label !== session.filter && remaining(d.label) > 0)
  useEffect(() => {
    if (reviewing) return
    // ほかの端末で正解した問題などは飛ばす。苦手ノートの復習中は、苦手ノートにない問題も飛ばす
    // （以前の版で出題予定に入ってしまった、まだ解いていない問題を出さないため）
    // 以前の版で出題予定に入った、ほかの日のドリルの問題も飛ばす
    const otherDrill = session.filter !== REVIEW && current?.tag !== session.filter
    if (current && (!eligible(session.filter, current.id, answeredIds, noteIds) || otherDrill)) {
      setSession({ ...session, index: session.index + 1 })
      return
    }
    // 英作文待ちのドリルが 0 本でも、苦手ノートの問題はコピーから出す
    if (!current && session.filter === REVIEW) {
      const batch = nextBatch(session, logs, noteIds, lookup)
      if (batch.length)
        setSession({ ...session, ids: [...session.ids, ...batch], endlessFrom: session.endlessFrom ?? session.ids.length })
    }
  })

  const today = daily(logs, goal)
  const days = earnings(logs, goal)
  const earned = days.reduce((s, d) => s + d.total, 0)
  const todayEarned = days.find((d) => d.date === localDate(new Date()))?.total ?? 0

  const next = useCallback(() => {
    setReviewing(null)
    setRound((r) => r + 1)
  }, [])

  const answered = (problem: Problem, position: string, correct: boolean, answer: string) => {
    const log: AnswerLog = { problemId: problem.id, correct, at: new Date().toISOString(), ...(correct ? {} : { answer }) }
    setLogs((prev) => [...prev, log])
    // 連続正解は解いた記録から数える（開き直しても続きから。ボーナスもここから）
    const info = combos([...logs, log])
    const nextCombo = info[info.length - 1].combo
    const bestBefore = Math.max(bestCombo, ...comboInfo.map((c) => c.combo))
    const newBest = nextCombo > bestBefore && nextCombo >= 3
    if (nextCombo > bestCombo) setBestCombo(nextCombo)
    const bonuses = info[info.length - 1].bonuses.map((b) => `${b.label} +${b.amount}円`)
    if (correct) correctFeedback(nextCombo, sound)
    else wrongFeedback(sound)
    // 今日の目標をちょうど達成したとき・苦手ノートを全部卒業したときは花火
    const cleared = info[info.length - 1].bonuses.some((b) => b.label === NOTE_CLEAR)
    if (today.today + 1 === goal || cleared) {
      if (sound) holdForFanfare(350) // 答えの読み上げは、鳴り終わってから
      setTimeout(() => goalFeedback(sound), 350)
      setCelebrate(cleared ? 'clear' : 'goal')
      window.clearTimeout(celebrateTimer.current)
      celebrateTimer.current = window.setTimeout(() => setCelebrate(null), 3500)
    }
    // 苦手ノートの出入り
    const note = status.get(problem.id)
    let badge: string | undefined
    if (!correct) badge = note && !note.graduated ? '📒 苦手ノートに残ります' : '📒 苦手ノートに入りました（正解すると卒業）'
    else if (note && !note.graduated)
      badge = note.streak + 1 >= GRADUATE ? '🎓 卒業！苦手ノートから外れました' : `📒 苦手ノート：あと${GRADUATE - note.streak - 1}回正解で卒業`
    // 答え合わせした時点で解いたことにする（結果は「次へ」を押すまで表示したまま）
    setReviewing({ problem, position, combo: nextCombo, newBest, badge, bonuses, log, inNote: !!note && !note.graduated })
    setSession({ ...session, index: session.index + 1 })
  }

  // 「これも正解」: 不正解だった答えを正解にする（お金・連続正解・苦手ノートも正解として計算し直す）
  const overrideAnswer = () => {
    if (!reviewing?.log) return
    const log = reviewing.log
    const id = logId(log)
    setOverrides((prev) => (prev.some((o) => o.id === id) ? prev : [...prev, { id, at: new Date().toISOString() }]))
    const fixed = applyOverrides([...rawLogs.filter((l) => logId(l) !== id), log], [...overrides, { id, at: '' }])
    const info = combos(fixed)
    const combo = info[info.length - 1].combo
    correctFeedback(combo, sound)
    setReviewing({
      ...reviewing,
      combo,
      newBest: false,
      bonuses: info[info.length - 1].bonuses.map((b) => `${b.label} +${b.amount}円`),
      badge: reviewing.inNote ? '🎓 卒業！苦手ノートから外れました' : undefined,
    })
  }

  const switchTab = (t: Tab) => {
    if (t !== 'practice') setReviewing(null)
    setTab(t)
  }

  return (
    <div className="app">
      <header className="header">
        <div className="header-row">
        <h1>
          英作文<span>ドリル</span>
        </h1>
        <button className="balance-chip" onClick={() => switchTab('rewards')} aria-label="かせいだお金">
          💰 {yen(earned)}
        </button>
        </div>
        <DailyBar daily={today} sound={sound} onToggleSound={() => setSound(!sound)} />
      </header>
      {celebrate === 'goal' && (
        <Confetti
          title="🎉 今日の目標達成！"
          lines={[{ text: `🔥 ${today.streak}日連続` }, { text: `💰 今日 +${yen(todayEarned)}`, earned: true }]}
        />
      )}
      {celebrate === 'clear' && (
        <Confetti
          title="🎓 苦手ノートを全部卒業！"
          lines={[{ text: `💰 ボーナス +${yen(EARN.noteClear)}`, earned: true }]}
        />
      )}
      {updateReady && (
        <button className="update-banner" onClick={() => location.reload()}>
          ✨ 新しいドリルが届きました。タップして更新
        </button>
      )}
      {sync?.error && (
        <button className="sync-warning" onClick={() => switchTab('settings')}>
          ⚠️ GitHub と同期できていません（設定タブで確認）
        </button>
      )}
      <nav className="tabs">
        <button className={tab === 'practice' ? 'active' : ''} onClick={() => switchTab('practice')}>
          練習
        </button>
        <button className={tab === 'analysis' ? 'active' : ''} onClick={() => switchTab('analysis')}>
          分析
        </button>
        <button className={tab === 'stats' ? 'active' : ''} onClick={() => switchTab('stats')}>
          履歴
        </button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => switchTab('settings')}>
          設定
        </button>
      </nav>

      {tab === 'rewards' ? (
        <Earnings days={days} onBack={() => switchTab('practice')} />
      ) : tab === 'analysis' ? (
        <Analysis logs={logs} lookup={lookup} />
      ) : tab === 'stats' ? (
        <Stats logs={logs} bestCombo={bestCombo} goal={goal} />
      ) : tab === 'settings' ? (
        <Settings hasLogs={logs.length > 0} onReset={() => {
            setLogs([])
            setOverrides([])
          }} goal={goal} onGoalChange={setGoal} fill={fill} onFillChange={setFill} />
      ) : (
        <>
          <div className="filter">
            <select value={session.filter} onChange={(e) => start(e.target.value)} aria-label="出題範囲">
              {DRILLS.map((d) => (
                <option key={d.name} value={d.label}>
                  {d.label}（残り{remaining(d.label)}）
                </option>
              ))}
              {DONE_DRILLS.map((d) => (
                <option key={d.name} value={`done:${d.name}`} disabled>
                  ✅ {d.label}（完了）
                </option>
              ))}
              <option value={REVIEW} disabled={noteIds.size === 0 && session.filter !== REVIEW}>
                {REVIEW}（{countNotes.size}）
              </option>
            </select>
            <p className="muted small review-note">
              ✍️ 英作文待ち {DRILLS.length}本{LISTENING_DRILLS > 0 ? `・🎧 聞き取り中 ${LISTENING_DRILLS}本` : ''}
              {DONE_DRILLS.length > 0 ? `・✅ 完了 ${DONE_DRILLS.length}本` : ''}
            </p>
            {session.filter === REVIEW ? (
              <p className="muted small review-note">苦手ノートの復習中。正解すると卒業します。</p>
            ) : null}
          </div>

          {shown ? (
            <Practice
              key={`${round}-${shown.problem.id}`}
              problem={shown.problem}
              position={shown.position}
              onAnswered={(correct, answer) => answered(shown.problem, shown.position, correct, answer)}
              onNext={next}
              onOverride={reviewing ? overrideAnswer : undefined}
              combo={reviewing ? shown.combo : 0}
              newBest={reviewing ? shown.newBest : false}
              badge={reviewing ? shown.badge : undefined}
              bonuses={reviewing ? shown.bonuses : undefined}
              fill={fill}
            />
          ) : (
            <div className="done">
              <p>
                {PROBLEMS.length === 0 && session.filter !== REVIEW
                  ? '英作文待ちのドリルがありません。聞き取りドリルで 20 文全部聞き終わったドリルが、ここに出ます。'
                  : allDone && session.filter === REVIEW
                    ? '🎉 苦手ノートを全部卒業しました！'
                    : allDone
                    ? others.length > 0
                      ? `🎉 ${session.filter}を全部解きました！`
                      : noteIds.size > 0
                        ? `🎉 今あるドリルは全部解きました！間違えた${noteIds.size}問は苦手ノートで復習しましょう。`
                        : '🎉 今あるドリルは全部解きました！新しいドリルが届くのを待ちましょう。'
                    : '読み込み中…'}
              </p>
              {allDone && session.filter !== REVIEW && others.length > 0 && (
                <div className="next-drills">
                  {others.map((d) => (
                    <button key={d.name} className="sub-btn" onClick={() => start(d.label)}>
                      次は {d.label}（残り{remaining(d.label)}）
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
