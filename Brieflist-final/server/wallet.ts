// 서버가 확인하는 토큰 잔액. 저장소(DB)가 없어서 잔액을 서명해 브라우저가 들고 다니게 한다.
// 서명을 모르면 잔액을 고칠 수 없다. 한계는 docs/기능상태.md 에 적어 두었다.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export interface WalletState {
  u: string // 계정
  b: number // 토큰 잔액
  n: number // 일련번호. 바뀔 때마다 1씩 오른다
  r: number // 돌려받을 수 있는 사용 횟수(쓴 만큼만 반환할 수 있다)
  p?: string // 무제한 패스 만료 시각
}

export const PACK_TOKENS = 10 // 모의 충전 1회분
export const PASS_DAYS = 30

type Env = Record<string, string | undefined>

// 서명 키. APP_WALLET_SECRET 이 있으면 그것을, 없으면 계정 설정에서 만든 값을 쓴다. 아무 설정도 없으면 쓰지 않는다.
export function walletSecret(env: Env, isDev: boolean): string | null {
  if (env.APP_WALLET_SECRET) return env.APP_WALLET_SECRET
  const base = [env.APP_USERS, env.APP_PASSWORD, env.SUPABASE_SERVICE_ROLE_KEY].filter(Boolean).join('|')
  if (base) return createHash('sha256').update(`brieflist-wallet|${base}`).digest('hex')
  return isDev ? 'dev-wallet-secret' : null
}

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url')

export function seal(state: WalletState, secret: string): string {
  const body = Buffer.from(JSON.stringify(state), 'utf8').toString('base64url')
  return `${body}.${sign(body, secret)}`
}

export function open(token: unknown, secret: string, user: string): WalletState | null {
  if (typeof token !== 'string' || token.length > 2000) return null
  const [body, sig, extra] = token.split('.')
  if (!body || !sig || extra !== undefined) return null
  const want = Buffer.from(sign(body, secret))
  const got = Buffer.from(sig)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<WalletState>
    if (s.u !== user || !Number.isInteger(s.b) || !Number.isInteger(s.n) || !Number.isInteger(s.r) || (s.b as number) < 0 || (s.r as number) < 0) return null
    return { u: s.u, b: s.b as number, n: s.n as number, r: s.r as number, ...(typeof s.p === 'string' ? { p: s.p } : {}) }
  } catch {
    return null
  }
}

export const passActive = (s: WalletState, now = Date.now()) => !!s.p && Date.parse(s.p) > now

// 서버가 한 번 본 일련번호보다 작은 오래된 기록(되돌려 쓰기)을 거절하기 위한 메모리 장부.
// 서버가 다시 시작되면 비워지므로 완전한 방어는 아니다.
const seen = new Map<string, number>()
export const lastSerial = (user: string) => seen.get(user)
export const markSerial = (user: string, n: number) => { if (n > (seen.get(user) ?? -1)) seen.set(user, n) }
export const _resetLedger = () => seen.clear()

export function initial(user: string, grant: number): WalletState {
  return { u: user, b: grant, n: 0, r: 0 }
}

export type Action = 'sync' | 'spend' | 'refund' | 'buy-tokens' | 'buy-pass'

// 한 번의 동작을 적용한 새 상태. 무제한 계정은 호출하지 않는다.
export function apply(s: WalletState, action: Action, now = Date.now()): { state: WalletState; ok: boolean } {
  const next = { ...s }
  let ok = true
  if (action === 'spend') {
    if (passActive(s, now)) { /* 패스 중에는 쓰지 않는다 */ }
    else if (s.b < 1) ok = false
    else { next.b -= 1; next.r += 1 }
  } else if (action === 'refund') {
    if (passActive(s, now)) ok = true
    else if (s.r < 1) ok = false
    else { next.b += 1; next.r -= 1 }
  } else if (action === 'buy-tokens') {
    next.b += PACK_TOKENS
  } else if (action === 'buy-pass') {
    const base = passActive(s, now) ? Date.parse(s.p as string) : now
    next.p = new Date(base + PASS_DAYS * 86400_000).toISOString()
  }
  if (action !== 'sync' && ok) next.n += 1
  return { state: next, ok }
}
