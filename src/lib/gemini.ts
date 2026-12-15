// Gemini に分析してもらう（分析タブの「間違いのくせ」）
// キーは、聞き取りドリルかスピーキング練習（同じサイト）で入れたものを使う（このブラウザの中にだけある）

const MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest']
const KEY = 'listening.geminiKey'
const SPEAKING_KEY = 'speaking.geminiKey'

const read = (k: string): string => {
  try {
    const v = localStorage.getItem(k)
    return v ? String(JSON.parse(v)) : ''
  } catch {
    return ''
  }
}

/** 聞き取りドリルのキー → スピーキング練習のキーの順 */
export const getGeminiKey = () => read(KEY) || read(SPEAKING_KEY)

export class GeminiError extends Error {}

const textOf = (data: unknown) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((data as any)?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim()

/** 1 回呼ぶ。混んでいる・止まったときは次のモデルへ */
export async function callGemini(prompt: string): Promise<string> {
  const key = getGeminiKey()
  if (!key) throw new GeminiError('Gemini のキーがありません（聞き取りドリルかスピーキング練習の設定で入れてください）')
  let last = ''
  for (const model of MODELS) {
    // 考える設定は世代で書き方が違うので、だめなら外して頼み直す
    for (const thinking of [{ thinkingBudget: 0 }, null]) {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 30_000)
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 8192, ...(thinking ? { thinkingConfig: thinking } : {}) },
          }),
          signal: ctrl.signal,
        })
        if (res.ok) {
          const text = textOf(await res.json())
          if (text) return text
          last = '返事が空でした'
          break
        }
        last = `${model}: ${res.status}`
        if (res.status === 401 || res.status === 403) throw new GeminiError('Gemini のキーが使えません（聞き取りドリルの設定で確認してください）')
        if (res.status === 400 && thinking) continue
        break
      } catch (e) {
        if (e instanceof GeminiError) throw e
        last = ctrl.signal.aborted ? `${model}: 30秒たっても返事がありません` : `${model}: ${String(e)}`
        break
      } finally {
        clearTimeout(timer)
      }
    }
  }
  throw new GeminiError(`分析できませんでした（${last}）`)
}
