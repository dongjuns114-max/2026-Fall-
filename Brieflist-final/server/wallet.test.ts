import { beforeEach, describe, expect, it } from 'vitest'
import { handleWallet } from './handlers.js'
import { _resetLedger, apply, initial, open, seal } from './wallet.js'

const env = { APP_USERS: JSON.stringify({ prof: 'professor-pass-123', boss: 'admin-pass-1234567', zero: 'zero-pass-12345678' }), APP_ADMINS: 'boss', APP_TOKENS: '{"zero":0}' }
const auth = (id: string, pw: string) => `Bearer ${encodeURIComponent(id)}:${encodeURIComponent(pw)}`
const prof = auth('prof', 'professor-pass-123')

type Reply = { ok: boolean; unlimited: boolean; balance: number; passUntil: string | null; wallet: string | null; error?: string }
const call = async (body: object, a = prof, e: Record<string, string | undefined> = env) => {
  const r = await handleWallet(body, a, e, false)
  return { status: r.status, json: r.json as Reply }
}

beforeEach(() => _resetLedger())

describe('서명된 토큰 잔액(서버)', () => {
  it('처음 열면 지급량(기본 10개)이 들어온다', async () => {
    const r = await call({ action: 'sync' })
    expect(r.status).toBe(200)
    expect(r.json.balance).toBe(10)
    expect(r.json.wallet).toBeTruthy()
  })

  it('쓰면 1개 줄고, 0이면 거절한다', async () => {
    let w = (await call({ action: 'sync' })).json.wallet!
    for (let i = 9; i >= 0; i--) {
      const r = await call({ action: 'spend', wallet: w })
      expect(r.json).toMatchObject({ ok: true, balance: i })
      w = r.json.wallet!
    }
    expect((await call({ action: 'spend', wallet: w })).json.ok).toBe(false)
  })

  it('잔액을 고치거나 다른 계정의 기록을 쓰면 거절한다', async () => {
    const w = (await call({ action: 'sync' })).json.wallet!
    const [body, sig] = w.split('.')
    const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), b: 9999 })).toString('base64url')
    expect((await call({ action: 'spend', wallet: `${edited}.${sig}` })).status).toBe(409)
    expect((await call({ action: 'spend', wallet: 'abc.def' })).status).toBe(409)
    // 다른 계정에서 받은 기록
    const other = (await call({ action: 'sync' }, auth('zero', 'zero-pass-12345678'))).json.wallet!
    expect((await call({ action: 'spend', wallet: other })).status).toBe(409)
  })

  it('한 번 쓴 뒤 예전 기록을 되돌려 쓰면 거절한다', async () => {
    const first = (await call({ action: 'sync' })).json.wallet!
    await call({ action: 'spend', wallet: first })
    expect((await call({ action: 'spend', wallet: first })).status).toBe(409)
  })

  it('실패한 내보내기만 돌려받을 수 있고, 쓴 횟수보다 많이는 안 된다', async () => {
    let w = (await call({ action: 'sync' })).json.wallet!
    w = (await call({ action: 'spend', wallet: w })).json.wallet!
    const back = await call({ action: 'refund', wallet: w })
    expect(back.json).toMatchObject({ ok: true, balance: 10 })
    const again = await call({ action: 'refund', wallet: back.json.wallet! })
    expect(again.json).toMatchObject({ ok: false, balance: 10 })
  })

  it('관리자는 무제한이고 기록을 만들지 않는다', async () => {
    const r = await call({ action: 'spend' }, auth('boss', 'admin-pass-1234567'))
    expect(r.json).toMatchObject({ ok: true, unlimited: true, wallet: null })
  })

  it('APP_TOKENS 지급량을 따르고, 지급량 0이면 쓸 수 없다', async () => {
    const r = await call({ action: 'spend' }, auth('zero', 'zero-pass-12345678'))
    expect(r.json.ok).toBe(false)
    expect(r.json.balance).toBe(0)
  })

  it('충전과 무제한 패스(모의)', async () => {
    const z = auth('zero', 'zero-pass-12345678')
    let w = (await call({ action: 'sync' }, z)).json.wallet!
    const bought = await call({ action: 'buy-tokens', wallet: w }, z)
    expect(bought.json.balance).toBe(10)
    w = (await call({ action: 'buy-pass', wallet: bought.json.wallet! }, z)).json.wallet!
    const used = await call({ action: 'spend', wallet: w }, z)
    expect(used.json).toMatchObject({ ok: true, balance: 10 })
    expect(used.json.passUntil).toBeTruthy()
  })

  it('로그인하지 않았거나 서명 설정이 없으면 막는다', async () => {
    expect((await call({ action: 'sync' }, 'Bearer nope')).status).toBe(401)
    expect((await call({ action: 'nonsense' })).status).toBe(400)
  })
})

describe('잔액 계산', () => {
  it('서명은 키가 다르면 통하지 않는다', () => {
    const s = initial('prof', 3)
    expect(open(seal(s, 'key-a'), 'key-b', 'prof')).toBeNull()
    expect(open(seal(s, 'key-a'), 'key-a', 'prof')).toEqual(s)
  })
  it('패스 기간에는 토큰이 줄지 않는다', () => {
    const now = Date.now()
    const s = { ...initial('prof', 1), p: new Date(now + 1000).toISOString() }
    expect(apply(s, 'spend', now).state.b).toBe(1)
  })
})

describe('둘러보기 입장', () => {
  const guest = auth('guest', 'guest')
  const on = { ...env, GUEST_ACCESS: 'on' }
  it('켜져 있지 않으면 거절한다', async () => {
    expect((await call({ action: 'sync' }, guest)).status).toBe(401)
  })
  it('켜져 있으면 30개를 받고, 방문자마다 새로 받는다', async () => {
    const a = await call({ action: 'spend' }, guest, on)
    expect(a.json).toMatchObject({ ok: true, unlimited: false, balance: 29 })
    expect((await call({ action: 'sync' }, guest, on)).json.balance).toBe(30)
  })
})
