import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// 1 日の目標を 20 問にする（1 回だけ。そのあと設定で変えたら、それに従う）
if (!localStorage.getItem('sakubun.goal20')) {
  localStorage.setItem('sakubun.goal', '20')
  localStorage.setItem('sakubun.goal20', '1')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// ホーム画面に追加したとき、オフラインでも開けるようにする
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
