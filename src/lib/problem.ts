import type { Card, Problem, Token } from '../types'

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,;:?!"]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** 文頭の大文字は答えのヒントになるので、カードでは小文字にする（I は除く） */
function cardLabel(display: string, first: boolean) {
  const text = display.replace(/[.,;:?!]+$/, '')
  return first && !/^I\b/.test(text) ? text[0].toLowerCase() + text.slice(1) : text
}

export function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function makeCards(tokens: Token[]): Card[] {
  const cards: Omit<Card, 'id'>[] = tokens.map((t, i) =>
    t.gloss
      ? { label: t.gloss, typed: true, prefix: t.prefix && (i === 0 ? t.prefix.toLowerCase() : t.prefix) }
      : { label: cardLabel(t.display, i === 0), typed: false },
  )
  // 正解の順に並んでしまったら混ぜ直す
  let order = shuffle(cards.map((_, i) => i))
  while (cards.length > 2 && order.every((v, i) => v === i)) order = shuffle(order)
  return order.map((i, id) => ({ ...cards[i], id }))
}

export interface Grade {
  correct: boolean
  /** 並べた各位置が模範解答と一致しているか */
  positions: boolean[]
}

const withoutArticles = (s: string) =>
  s
    .split(' ')
    .filter((w) => !/^(?:a|an|the)$/.test(w))
    .join(' ')

/** 入力した語が合っているか。冠詞は覚える対象にしないので、入力式の中の a / the の有無や違いは問わない */
export function matches(token: Token, value: string) {
  const w = normalize(value)
  if (token.accepts.includes(w)) return true
  return !!token.gloss && token.accepts.some((a) => withoutArticles(a) === withoutArticles(w))
}

/** 文頭・文末のどちらに置いてもよい語句（時・場所・条件など）の始まりの語 */
const MOVABLE = new Set(
  'at in on during every last next this yesterday today tonight tomorrow when while if because although though once unless after before since until'.split(
    ' ',
  ),
)
/** 文の中にこれがあると節が 2 つ以上あるので、語句を動かすと意味や文法が崩れやすい */
const CLAUSE = new Set(
  'and but or so if when while because that until before after unless although though which who where whether than then'.split(' '),
)
/** 文と文をつなぐ語。文頭の語句は、この前（前半の文の終わり）に移してもよい */
const JOIN = new Set(['and', 'but', 'so', 'or'])
/** 時を表す語句か（every Sunday morning / at exactly nine o'clock / last night / on Thursday など） */
const TIME_START = new Set('every last next this yesterday today tonight tomorrow'.split(' '))
const TIME_WORD =
  /^(?:\d+|o'clock|morning|afternoon|evening|night|noon|midnight|weekend|week|month|year|day|half|quarter|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|christmas|easter|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)$/
/** to のあとに来ても動詞ではない語（to the shops / to my mum など。このときの to は前置詞） */
const NOT_VERB = /^(?:the|a|an|my|our|your|his|her|their|its|this|that|these|those|me|him|us|them|it|you|school|work|bed|church|town|london|\d+)$/

/** 期間（for days / for an hour / for ages など） */
const DURATION = /^(?:\d+|seconds?|minutes?|hours?|days?|weeks?|months?|years?|ages|decades?|while|ever)$/

function isTime(phrase: Token[]) {
  const ws = words(phrase)
  return (
    TIME_START.has(ws[0]) ||
    (['at', 'on', 'in', 'during', 'after', 'before', 'by', 'until', 'till', 'since'].includes(ws[0]) &&
      ws.slice(1).some((w) => TIME_WORD.test(w))) ||
    (ws[0] === 'for' && ws.slice(1).some((w) => DURATION.test(w)))
  )
}

/** 値段（for only three pounds / for £5 / for 10 euros など） */
const MONEY = /^(?:£\d+|\$\d+|€\d+|pounds?|quid|pence|p|euros?|dollars?|yen|cents?)$/
function isPrice(phrase: Token[]) {
  const ws = words(phrase)
  return ws[0] === 'for' && ws.slice(1).some((w) => MONEY.test(w))
}

/** 場所の語句を始める前置詞（from the post office も場所として扱う） */
const PLACE_PREP = ['in', 'at', 'from']
/** for me / for her など（〜のために） */
const isForSomeone = (phrase: Token[]) => /^for (?:me|you|him|her|us|them)$/.test(words(phrase).join(' '))

/** はっきり場所を表す語句か（in the flat / at the market / in our garden）。in ink のような冠詞のないものは含めない */
function isPlace(phrase: Token[]) {
  const ws = words(phrase)
  return PLACE_PREP.includes(ws[0]) && /^(?:the|a|an|my|our|your|his|her|their)$/.test(ws[1] ?? '') && ws.length <= 5
}

/** 文の頭にも後ろにも置ける節を始める語 */
const SUBORDINATE = new Set(['when', 'while', 'before', 'after', 'because', 'if', 'once', 'until', 'unless', 'although', 'though', 'whenever', 'since'])

/** 「, so」「, but」のように、読点のあとで次の文を始める語 */
const SPLIT = new Set([...JOIN, 'because', 'although', 'though', 'while', 'when', 'if', 'unless', 'until', 'before', 'after'])
/** 直後の語句と結びついている語（almost every morning など） */
const BOUND = new Set('almost nearly only just about around roughly even'.split(' '))

const firstWord = (t: Token) => normalize(t.prefix ?? t.display).split(' ')[0]
const words = (ts: Token[]) => ts.flatMap((t) => normalize(t.prefix ? `${t.prefix} ${t.display}` : t.display).split(' '))

/**
 * 模範解答のほかに正解にする語順。
 * - 文頭の「On Boxing Day,」のような語句を文末、または and / but の前に回したもの
 * - 文末の「at the Christmas market」のような短い語句（5 語まで）を文頭に出したもの。
 *   「, so」「, but」などでつながった文では、それぞれの文の中でだけ動かす（文をまたぐと意味が変わるため）
 */
export function otherOrders(tokens: Token[]): Token[][] {
  const n = tokens.length
  const out: Token[][] = []
  if (MOVABLE.has(firstWord(tokens[0]))) {
    for (let k = 1; k <= Math.min(6, n - 2); k++) {
      if (/,$/.test(tokens[k - 1].display)) {
        const phrase = tokens.slice(0, k)
        const rest = tokens.slice(k)
        out.push([...rest, ...phrase])
        // 「…, and then …」の前（前半の文の終わり）に入れてもよい
        rest.forEach((t, j) => {
          if (j > 0 && JOIN.has(firstWord(t))) out.push([...rest.slice(0, j), ...phrase, ...rest.slice(j)])
        })
        break
      }
    }
  }
  // 「…, so …」「…, but …」のように 2 つの文がつながっているときは、それぞれの文の中で考える
  const starts = [0]
  for (let i = 1; i < n; i++) if (/,$/.test(tokens[i - 1].display) && SPLIT.has(firstWord(tokens[i]))) starts.push(i)
  starts.forEach((s, si) => {
    const e = starts[si + 1] ?? n
    const lead = s > 0 ? s + 1 : 0 // 後ろの文の先頭の so / but などは動かさない
    for (let k = e - 1; k >= Math.max(lead + 2, e - 5); k--) {
      const chunk = tokens.slice(k, e)
      const rest = tokens.slice(lead, k)
      if (!MOVABLE.has(firstWord(tokens[k]))) continue
      if (chunk.slice(1).some((t) => MOVABLE.has(firstWord(t)))) continue // around cups of … at the market のようにまとまりが切れる
      if (rest.some((t) => /[,.?!;:]$/.test(t.display))) continue // 文がさらに分かれている・読点がある
      if (words(rest).some((w) => CLAUSE.has(w))) continue
      if (BOUND.has(words(rest)[words(rest).length - 1])) continue
      out.push([...tokens.slice(0, lead), ...chunk, ...rest, ...tokens.slice(e)])
    }
    // 文の最後に時・場所の語句が 2 つ続くとき（… every Sunday morning at exactly nine o'clock）は、
    // 2 つの順番を入れ替えても、どちらか（または両方）を文の頭に出してもよい
    // ただし、どちらも「時」の語句か、「場所 ＋ 時」「場所 ＋ 値段」のときだけ
    // （in ink や on a breadstick のように動詞と結びついた語句は動かさない）
    const kind = (from: number, to: number): 'time' | 'price' | 'place' | 'for' | null => {
      if (to - from > 5) return null
      const starts = (w: string) => MOVABLE.has(w) || w === 'for' || w === 'from'
      if (!starts(firstWord(tokens[from]))) return null
      if (tokens.slice(from + 1, to).some((t) => starts(firstWord(t)))) return null
      const phrase = tokens.slice(from, to)
      if (isForSomeone(phrase)) return 'for'
      return isTime(phrase) ? 'time' : isPrice(phrase) ? 'price' : isPlace(phrase) ? 'place' : null
    }
    const isPhrase = (from: number, to: number) => kind(from, to) !== null
    for (let k2 = e - 1; k2 >= Math.max(lead + 3, e - 5); k2--) {
      if (!isPhrase(k2, e)) continue
      for (let k1 = k2 - 1; k1 >= Math.max(lead + 2, k2 - 5); k1--) {
        if (!isPhrase(k1, k2)) continue
        const rest = tokens.slice(lead, k1)
        const kinds = [kind(k1, k2), kind(k2, e)]
        // 「for me」と場所（… for me at the local building society）は、2 つの順番を入れ替えるだけ
        if (kinds.includes('for')) {
          if (!kinds.includes('place')) break
          const rest = tokens.slice(lead, k1)
          if (rest.some((t) => /[,.?!;:]$/.test(t.display))) break
          out.push([...tokens.slice(0, lead), ...rest, ...tokens.slice(k2, e), ...tokens.slice(k1, k2), ...tokens.slice(e)])
          break
        }
        if (!kinds.includes('time') && !kinds.includes('price')) break // 場所 ＋ 場所 は動かさない
        if (rest.some((t) => /[,.?!;:]$/.test(t.display))) break
        if (words(rest).some((w) => CLAUSE.has(w)) || BOUND.has(words(rest)[words(rest).length - 1])) break
        const a = tokens.slice(k1, k2)
        const b = tokens.slice(k2, e)
        const head = tokens.slice(0, lead)
        const tail = tokens.slice(e)
        const bothTime = kinds[0] === 'time' && kinds[1] === 'time'
        for (const order of [
          [...rest, ...b, ...a],
          [...b, ...rest, ...a],
          [...a, ...rest, ...b],
          // 2 つとも文の頭に出すのは、どちらも「時」のときだけ（In the flat for days, … は不自然）
          ...(bothTime ? [[...a, ...b, ...rest], [...b, ...a, ...rest]] : []),
        ])
          out.push([...head, ...order, ...tail])
        break
      }
    }

    // 文の最後の「when / because / if … などで始まる節」は、長くても文の頭に出してよい
    // （I was the guinea pig when my sister tried out … → When my sister tried out …, I was the guinea pig.）
    for (let k = lead + 2; k < e - 1; k++) {
      if (!SUBORDINATE.has(firstWord(tokens[k]))) continue
      const clause = tokens.slice(k, e)
      const rest = tokens.slice(lead, k)
      if (clause.slice(0, -1).some((t) => /[,.?!;:]$/.test(t.display))) break // 節の途中で文が分かれている
      if (rest.some((t) => /[,.?!;:]$/.test(t.display)) || words(rest).some((w) => CLAUSE.has(w))) break
      out.push([...tokens.slice(0, lead), ...clause, ...rest, ...tokens.slice(e)])
      break
    }

    // 「時の語句」と「to ＋ 動詞（〜するために）」が続くとき（… on Saturday to raise money for the roof）は、
    // 2 つの順番を入れ替えても、時の語句を文の頭に出してもよい
    const purposeAt = (i: number) => {
      const ws = words(tokens.slice(i, i + 2))
      return ws[0] === 'to' && ws[1] !== undefined && !NOT_VERB.test(ws[1])
    }
    const timeAt = (from: number, to: number) =>
      to - from >= 1 &&
      to - from <= 5 &&
      MOVABLE.has(firstWord(tokens[from])) &&
      !tokens.slice(from + 1, to).some((t) => MOVABLE.has(firstWord(t))) &&
      isTime(tokens.slice(from, to))
    const tryPair = (restEnd: number, first: [number, number], second: [number, number], timeFirst: boolean) => {
      const rest = tokens.slice(lead, restEnd)
      if (rest.length < 2 || rest.some((t) => /[,.?!;:]$/.test(t.display))) return
      if (words(rest).some((w) => CLAUSE.has(w)) || BOUND.has(words(rest)[words(rest).length - 1])) return
      const a = tokens.slice(...first)
      const b = tokens.slice(...second)
      const t = timeFirst ? a : b
      const p = timeFirst ? b : a
      const head = tokens.slice(0, lead)
      const tail = tokens.slice(e)
      for (const order of [[...rest, ...b, ...a], [...t, ...rest, ...p]]) out.push([...head, ...order, ...tail])
    }
    for (let pos = lead + 2; pos < e; pos++) {
      if (!purposeAt(pos) || e - pos > 7) continue
      // 時 → 目的（… on Saturday to raise money for the roof.）
      if (!words(tokens.slice(pos, e)).some((w) => CLAUSE.has(w)))
        for (let k = pos - 1; k >= Math.max(lead + 2, pos - 5); k--)
          if (timeAt(k, pos)) {
            tryPair(k, [k, pos], [pos, e], true)
            break
          }
      // 目的 → 時（… to raise money for the roof on Saturday.）
      for (let k = e - 1; k > pos + 1 && k >= e - 5; k--)
        if (timeAt(k, e) && !words(tokens.slice(pos, k)).some((w) => CLAUSE.has(w))) {
          tryPair(pos, [pos, k], [k, e], false)
          break
        }
    }

    // 文の最後に「前置詞で始まる語句」が 2〜3 個続くとき（is closed for refurbishment until the end of February）は、
    // その順番をどう並べ替えてもよい。of はその前の語句の一部（the end of February）、to は動詞と結びつきやすいので区切りにしない
    const tail: number[] = [] // 語句の始まりの位置（後ろから）
    for (let k = e - 1; k >= lead + 2 && tail.length < 3; k--) {
      if (!PP_START.has(firstWord(tokens[k]))) continue
      const end = tail.length ? tail[tail.length - 1] : e
      if (end - k > 6 || !looseFree(tokens.slice(k, end))) break
      if (tokens.slice(k, end - 1).some((t) => /[,.?!;:]$/.test(t.display))) break
      if (words(tokens.slice(k, end)).slice(1).some((w) => CLAUSE.has(w))) break
      // in the weeks before Remembrance Day は「〜の前の数週間」で 1 つのまとまり
      if (/^(?:before|after|since|until)$/.test(firstWord(tokens[k])) && /^(?:minutes|hours|days|weeks|months|years|run-up)$/.test(words(tokens.slice(0, k)).pop() ?? '')) break
      tail.push(k)
    }
    if (tail.length >= 2) {
      const starts = [...tail].reverse()
      const rest = tokens.slice(lead, starts[0])
      if (rest.length >= 2 && !rest.some((t) => /[,.?!;:]$/.test(t.display)) && !BOUND.has(words(rest)[words(rest).length - 1])) {
        const phrases = starts.map((st, i) => tokens.slice(st, starts[i + 1] ?? e))
        for (const perm of permutations(phrases).slice(1))
          out.push([...tokens.slice(0, lead), ...rest, ...perm.flat(), ...tokens.slice(e)])
      }
    }
  })

  // 「If you don't descale it regularly, the kettle will …」の it と the kettle は入れ替えてもよい
  // （If you don't descale the kettle regularly, it will …）。
  // 文頭の when / if … の節の中の it と、読点の直後（主節の主語）の the ＋ 名詞 のときだけ
  for (const order of [tokens, ...out]) {
    if (!SUBORDINATE.has(firstWord(order[0]))) continue
    const comma = order.findIndex((t) => /,$/.test(t.display))
    if (comma < 1 || comma + 1 >= order.length) continue
    const it = order.slice(0, comma + 1).findIndex((t) => !t.gloss && normalize(t.display) === 'it')
    const noun = order[comma + 1]
    const ws = normalize(noun.display).split(' ')
    if (it < 1 || noun.gloss || ws.length < 2 || !DETERMINER.test(ws[0])) continue
    const swapped = [...order]
    swapped[it] = noun
    swapped[comma + 1] = order[it]
    out.push(swapped)
  }
  return out
}

/** 文末で並べ替えてよい語句の始まりの前置詞 */
const PP_START = new Set('at in on for until till by from during since after before with without within through across near'.split(' '))

const AFTER_PARTICLE = new Set('again up down out off in on over back away too then and'.split(' '))
/** before the new season started のように、節を作る動詞（-ed のほか） */
const CLAUSE_VERB = new Set('is was are were has had have got came went began left arrived starts finishes opens comes goes gets'.split(' '))
const SUBJECT = new Set(['i', 'he', 'she', 'we', 'they'])
const ING_NOUN = new Set(
  'during evening morning building ceiling wedding pudding king ring thing nothing something anything everything spring string wing meeting ceiling clothing'.split(' '),
)
/**
 * 並べ替えてよい「前置詞 ＋ 名詞」の語句か。次のものは動詞や前の語と結びついているので動かさない
 * - booked it in / fell asleep with the telly on again（副詞の in / on）
 * - with fans watching the rugby / an old spade he has had（語句の中に動詞がある）
 * - covered in ink（冠詞のない in ink など。for supper・for decades のような for と、時の語句・地名は動かしてよい）
 */
function looseFree(phrase: Token[]) {
  const ws = words(phrase)
  if (ws.length < 2 || AFTER_PARTICLE.has(ws[1])) return false
  if (ws.some((w) => w === 'to' || SUBJECT.has(w) || (/ing$/.test(w) && !ING_NOUN.has(w)))) return false
  const second = (phrase.flatMap((t) => t.display.split(' '))[1] ?? '').replace(/[.,;:?!]+$/, '')
  const marked = /^(?:the|a|an|my|our|your|his|her|their|its|this|that|these|those|some|every|each|\d+)$/i.test(second) || /^[A-Z]/.test(second)
  // until / before / after / since は節（until you finish）も始めるので、後ろが名詞のはっきりした形のときだけ
  if (CLAUSE.has(ws[0]) || ws[0] === 'since')
    return (marked || isTime(phrase)) && !ws.slice(1).some((w) => /ed$/.test(w) || CLAUSE_VERB.has(w))
  return marked || ws[0] === 'for' || isTime(phrase)
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs]
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]))
}

const DETERMINER = /^(?:the|this|that|these|those|my|our|your|his|her|their)$/

const sameOrder = (tokens: Token[], got: string[]) =>
  got.join(' ') === tokens.map((t) => t.accepts[0]).join(' ') ||
  (got.length === tokens.length && got.every((w, i) => matches(tokens[i], w)))

/** answer: 並べた順の語（入力式は入力した文字） */
export function grade(tokens: Token[], answer: string[]): Grade {
  const got = answer.map(normalize)
  // 同じ語のカードが 2 枚あるときなどは、置いた語の並びが模範解答と同じなら正解
  const correct = sameOrder(tokens, got) || otherOrders(tokens).some((order) => sameOrder(order, got))
  const positions = got.map((w, i) => (tokens[i] ? matches(tokens[i], w) : false))
  return { correct, positions: correct ? got.map(() => true) : positions }
}

const ENDS = /[,.;:?!]$/
/**
 * 穴うめで組み立てる位置（覚える語句と、そのまわり）。
 * 覚える語句（入力式）ごとに、前後の語を足して 4 語くらいのかたまりにする。読点・文の切れ目はまたがない。
 * 覚える語句がない文は、まん中あたりの 4 語。
 */
export function blankSpan(tokens: Token[], size = 4): number[] {
  const n = tokens.length
  if (n <= size + 1) return tokens.map((_, i) => i)
  const centers = tokens.map((t, i) => (t.gloss ? i : -1)).filter((i) => i >= 0)
  if (!centers.length) centers.push(Math.floor(n / 2))
  const out = new Set<number>()
  const grow = (c: number, cross: boolean) => {
    let from = c
    let to = c // 含む
    for (let step = 0; to - from + 1 < size && step < size * 2; step++) {
      const canLeft = from > 0 && (cross || !ENDS.test(tokens[from - 1].display))
      const canRight = to < n - 1 && (cross || !ENDS.test(tokens[to].display))
      // 左（主語や動詞の側）を先に足す
      if (canLeft && (step % 2 === 0 || !canRight)) from--
      else if (canRight) to++
      else break
    }
    return [from, to]
  }
  for (const c of centers) {
    let [from, to] = grow(c, false)
    // 短い節で 3 語に届かないときだけ、読点をまたいで足す
    if (to - from + 1 < 3) [from, to] = grow(c, true)
    for (let i = from; i <= to; i++) out.add(i)
  }
  return [...out].sort((a, b) => a - b)
}

export function prepare(p: Problem, fill = false) {
  const blanks = fill ? blankSpan(p.tokens) : p.tokens.map((_, i) => i)
  return { tokens: p.tokens, blanks, cards: makeCards(blanks.map((i) => p.tokens[i])) }
}

/** ヒント: 各語の最初の文字だけ見せる（例: booking reference → b······ r········） */
export function hintFor(answer: string) {
  return answer.replace(/\S+/g, (w) => w[0] + '·'.repeat(w.length - 1))
}
