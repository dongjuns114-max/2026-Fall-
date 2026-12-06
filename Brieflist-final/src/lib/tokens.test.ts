import { beforeEach, describe, expect, it } from 'vitest'

const store = new Map<string, string>()
const session = new Map<string, string>()
const mk = (m: Map<string, string>) => ({
  getItem: (k: string) => m.get(k) ?? null,
  setItem: (k: string, v: string) => void m.set(k, String(v)),
  removeItem: (k: string) => void m.delete(k),
})
Object.defineProperty(globalThis, 'localStorage', { value: mk(store), configurable: true })
Object.defineProperty(globalThis, 'sessionStorage', { value: mk(session), configurable: true })
Object.defineProperty(globalThis, 'window', { value: { dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} }, configurable: true })

import { PLAN_KEY } from './api'
import { setAccount } from './scope'
import { buyPass, buyTokens, loadWallet, plan, refund, spend } from './tokens'

beforeEach(() => { store.clear(); session.clear(); setAccount('prof') })

describe('내보내기 토큰', () => {
  it('처음 열 때 지급량을 한 번만 넣는다', () => {
    session.set(PLAN_KEY, '100')
    expect(loadWallet().balance).toBe(100)
    expect(loadWallet().balance).toBe(100)
  })
  it('내보내기 1회에 1개를 쓰고, 없으면 거절한다', () => {
    session.set(PLAN_KEY, '2')
    expect(spend('a')).toEqual({ ok: true, left: 1 })
    expect(spend('b')).toEqual({ ok: true, left: 0 })
    expect(spend('c')).toEqual({ ok: false })
  })
  it('무제한 계정은 쓰지 않는다', () => {
    session.set(PLAN_KEY, 'unlimited')
    expect(plan()).toBe('unlimited')
    expect(spend('a')).toEqual({ ok: true, left: 'unlimited' })
    expect(loadWallet().balance).toBe(0)
  })
  it('충전과 무제한 패스(모의)', () => {
    session.set(PLAN_KEY, '0')
    expect(spend('a')).toEqual({ ok: false })
    buyTokens(10)
    expect(loadWallet().balance).toBe(10)
    buyPass(30)
    expect(spend('b')).toEqual({ ok: true, left: 'unlimited' })
    expect(loadWallet().balance).toBe(10)
  })
  it('내보내기에 실패하면 토큰을 돌려주고, 무제한이면 건드리지 않는다', () => {
    session.set(PLAN_KEY, '3')
    spend('a')
    expect(loadWallet().balance).toBe(2)
    refund('a')
    expect(loadWallet().balance).toBe(3)
    expect(loadWallet().log[0].what).toContain('토큰 반환')
    buyPass(30)
    refund('b')
    expect(loadWallet().balance).toBe(3)
  })
  it('계정마다 잔액이 따로다', () => {
    session.set(PLAN_KEY, '5')
    spend('a')
    setAccount('other')
    expect(loadWallet().balance).toBe(5)
  })
})
