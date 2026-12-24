// 내보내기 토큰. 잔액은 서버(/api/wallet)가 서명해서 돌려주고, 브라우저는 서명된 값을 보관만 한다.
// 숫자를 고쳐도 서명이 맞지 않아 서버가 거절한다. 내보내기 파일 자체는 브라우저에서 만들어지므로 완전한 차단은 아니다.
// 결제는 연결하지 않았고, 충전은 모의로만 한다.
import { useEffect, useState } from 'react'
import { postApi } from './api'
import { scoped } from './scope'

const KEY = 'brieflist.wallet.v2'
const EVENT = 'brieflist-wallet'

export interface LogEntry { t: string; what: string; delta: number | 'pass' }
export interface Wallet { balance: number; passUntil?: string; unlimited: boolean; token?: string; log: LogEntry[] }

export const TOKEN_PACK = { tokens: 10, won: 1000 } // 가격은 가설
export const PASS = { days: 30, won: 5000 } // 가격은 가설

interface Reply { ok: boolean; unlimited: boolean; balance: number; passUntil: string | null; wallet: string | null }

function read(): Wallet {
  try {
    const raw = localStorage.getItem(scoped(KEY))
    const w = raw ? (JSON.parse(raw) as Partial<Wallet>) : {}
    return {
      balance: Number(w.balance) || 0,
      passUntil: w.passUntil,
      unlimited: !!w.unlimited,
      token: typeof w.token === 'string' ? w.token : undefined,
      log: Array.isArray(w.log) ? w.log.slice(0, 50) : [],
    }
  } catch {
    return { balance: 0, unlimited: false, log: [] }
  }
}

function write(w: Wallet) {
  try { localStorage.setItem(scoped(KEY), JSON.stringify(w)) } catch { /* 저장이 막혀도 이번 화면에서는 계속 쓴다 */ }
  window.dispatchEvent(new Event(EVENT))
}

export const hasPass = (w: Wallet) => !!w.passUntil && Date.parse(w.passUntil) > Date.now()
export const isUnlimited = (w: Wallet) => w.unlimited || hasPass(w)
export const label = (w: Wallet) => (isUnlimited(w) ? '무제한' : `${w.balance}개`)

const stamp = () => new Date().toISOString()
const addLog = (w: Wallet, what: string, delta: LogEntry['delta']): LogEntry[] => [{ t: stamp(), what, delta }, ...w.log].slice(0, 50)

// 요청이 겹치면 같은 서명 기록으로 두 번 보내 서버가 거절하므로 한 줄로 세워 보낸다.
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job)
  queue = run.catch(() => undefined)
  return run
}

type Action = 'sync' | 'spend' | 'refund' | 'buy-tokens' | 'buy-pass'

function call(action: Action, what?: string): Promise<{ reply: Reply; before: Wallet }> {
  return serial(async () => {
    const before = read()
    const reply = await postApi<Reply>('/api/wallet', { action, wallet: before.token, ...(what ? { what } : {}) })
    return { reply, before }
  })
}

function store(before: Wallet, reply: Reply, log?: [string, LogEntry['delta']]) {
  const base: Wallet = {
    balance: reply.balance,
    passUntil: reply.passUntil ?? undefined,
    unlimited: reply.unlimited,
    token: reply.wallet ?? undefined,
    log: before.log,
  }
  write(log ? { ...base, log: addLog(base, log[0], log[1]) } : base)
}

// 화면을 열 때 서버의 잔액을 가져온다. 처음이면 지급량이 들어온다.
export async function syncWallet(): Promise<void> {
  const { reply, before } = await call('sync')
  store(before, reply)
}

// 내보내기 1회에 토큰 1개. 무제한이거나 패스 중이면 쓰지 않고 기록만 남긴다.
export async function spend(what: string): Promise<{ ok: true; left: number | 'unlimited' } | { ok: false }> {
  const { reply, before } = await call('spend', what)
  if (!reply.ok) { store(before, reply); return { ok: false } }
  const free = reply.unlimited || (!!reply.passUntil && Date.parse(reply.passUntil) > Date.now())
  store(before, reply, [what, free ? 0 : -1])
  return { ok: true, left: free ? 'unlimited' : reply.balance }
}

// 내보내기가 실패했을 때 방금 쓴 토큰 1개를 돌려준다. 쓴 횟수보다 많이는 돌려주지 않는다.
export async function refund(what: string): Promise<void> {
  try {
    const { reply, before } = await call('refund')
    if (reply.ok && !reply.unlimited && before.balance < reply.balance) store(before, reply, [`${what} 실패, 토큰 반환`, 1])
    else store(before, reply)
  } catch { /* 반환 요청이 실패해도 원래 오류 안내는 계속한다 */ }
}

export async function buyTokens(): Promise<void> {
  const { reply, before } = await call('buy-tokens')
  store(before, reply, ['토큰 충전(모의)', TOKEN_PACK.tokens])
}

export async function buyPass(): Promise<void> {
  const { reply, before } = await call('buy-pass')
  store(before, reply, [`무제한 패스 ${PASS.days}일(모의)`, 'pass'])
}

// 화면에서 내보내기 직전에 부른다. 토큰이 없으면 안내하고 false.
export async function spendToken(say: (text: string, bad?: boolean) => void, what: string): Promise<boolean> {
  try {
    const r = await spend(what)
    if (!r.ok) {
      say('토큰이 부족합니다. 토큰·요금 화면에서 충전해 주세요.', true)
      return false
    }
    if (r.left !== 'unlimited') say(`${what}: 토큰 1개를 사용했습니다. 남은 토큰 ${r.left}개`)
    return true
  } catch (e) {
    say(`서버에서 토큰을 확인하지 못해 내보내지 않았습니다: ${(e as Error).message}`, true)
    return false
  }
}

export function useWallet(): Wallet {
  const [w, setW] = useState(read)
  useEffect(() => {
    const on = () => setW(read())
    window.addEventListener(EVENT, on)
    syncWallet().catch(() => undefined)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return w
}
