// 내보내기 토큰. 잔액은 이 기기의 브라우저에 계정별로 저장하며, 서버가 검증하지 않는다(시연용).
// 결제는 연결하지 않았고, 충전은 모의로만 된다.
import { useEffect, useState } from 'react'
import { PLAN_KEY } from './api'
import { scoped } from './scope'

const KEY = 'brieflist.wallet.v1'
const EVENT = 'brieflist-wallet'

export interface LogEntry { t: string; what: string; delta: number | 'pass' }
export interface Wallet { balance: number; passUntil?: string; granted: boolean; log: LogEntry[] }

export const TOKEN_PACK = { tokens: 10, won: 1000 } // 가격은 가설
export const PASS = { days: 30, won: 5000 } // 가격은 가설

// 서버가 로그인 때 알려 준 지급량. 로컬 개발에는 로그인이 없어 무제한으로 본다.
export function plan(): 'unlimited' | number {
  const v = sessionStorage.getItem(PLAN_KEY)
  if (v === null) return import.meta.env.DEV ? 'unlimited' : 0
  if (v === 'unlimited') return 'unlimited'
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

function read(): Wallet {
  try {
    const raw = localStorage.getItem(scoped(KEY))
    const w = raw ? (JSON.parse(raw) as Partial<Wallet>) : {}
    return { balance: Number(w.balance) || 0, passUntil: w.passUntil, granted: !!w.granted, log: Array.isArray(w.log) ? w.log.slice(0, 50) : [] }
  } catch {
    return { balance: 0, granted: false, log: [] }
  }
}

function write(w: Wallet) {
  try { localStorage.setItem(scoped(KEY), JSON.stringify(w)) } catch { /* 저장이 막혀도 이번 화면에서는 계속 쓴다 */ }
  window.dispatchEvent(new Event(EVENT))
}

// 처음 열 때 한 번만 지급량을 넣는다.
export function loadWallet(): Wallet {
  const w = read()
  if (!w.granted) {
    const p = plan()
    const next = { ...w, balance: w.balance + (p === 'unlimited' ? 0 : p), granted: true }
    write(next)
    return next
  }
  return w
}

export const hasPass = (w: Wallet) => !!w.passUntil && Date.parse(w.passUntil) > Date.now()
export const isUnlimited = (w: Wallet) => plan() === 'unlimited' || hasPass(w)
export const label = (w: Wallet) => (isUnlimited(w) ? '무제한' : `${w.balance}개`)

const stamp = () => new Date().toISOString()

// 내보내기 1회에 토큰 1개. 무제한이면 쓰지 않고 기록만 남긴다.
export function spend(what: string): { ok: true; left: number | 'unlimited' } | { ok: false } {
  const w = loadWallet()
  if (isUnlimited(w)) {
    write({ ...w, log: [{ t: stamp(), what, delta: 0 }, ...w.log].slice(0, 50) })
    return { ok: true, left: 'unlimited' }
  }
  if (w.balance < 1) return { ok: false }
  write({ ...w, balance: w.balance - 1, log: [{ t: stamp(), what, delta: -1 }, ...w.log].slice(0, 50) })
  return { ok: true, left: w.balance - 1 }
}

// 내보내기가 실패했을 때 방금 쓴 토큰 1개를 돌려준다. 무제한이면 하지 않는다.
export function refund(what: string) {
  const w = loadWallet()
  if (isUnlimited(w)) return
  write({ ...w, balance: w.balance + 1, log: [{ t: stamp(), what: `${what} 실패, 토큰 반환`, delta: 1 }, ...w.log].slice(0, 50) })
}

export function buyTokens(n = TOKEN_PACK.tokens) {
  const w = loadWallet()
  write({ ...w, balance: w.balance + n, log: [{ t: stamp(), what: '토큰 충전(모의)', delta: n }, ...w.log].slice(0, 50) })
}

export function buyPass(days = PASS.days) {
  const w = loadWallet()
  const base = hasPass(w) ? Date.parse(w.passUntil as string) : Date.now()
  write({ ...w, passUntil: new Date(base + days * 86400_000).toISOString(), log: [{ t: stamp(), what: `무제한 패스 ${days}일(모의)`, delta: 'pass' as const }, ...w.log].slice(0, 50) })
}

// 화면에서 내보내기 직전에 부른다. 토큰이 없으면 안내하고 false.
export function spendToken(say: (text: string, bad?: boolean) => void, what: string): boolean {
  const r = spend(what)
  if (!r.ok) {
    say('토큰이 부족합니다. 토큰·요금제 화면에서 충전해 주세요.', true)
    return false
  }
  if (r.left !== 'unlimited') say(`${what}: 토큰 1개를 사용했습니다. 남은 토큰 ${r.left}개`)
  return true
}

export function useWallet(): Wallet {
  const [w, setW] = useState(loadWallet)
  useEffect(() => {
    const on = () => setW(read())
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return w
}
