import { beforeEach, describe, expect, it } from 'vitest'

// 브라우저 저장소를 흉내 낸다.
const store = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size },
  },
  configurable: true,
})
// Object.keys(localStorage) 는 저장된 이름을 돌려줘야 한다.
const keysOf = () => [...store.keys()]
const real = Object.keys
Object.keys = ((o: object) => (o === globalThis.localStorage ? keysOf() : real(o))) as typeof Object.keys

import { adoptLegacyData, ownKeys, scoped, setAccount } from './scope'

beforeEach(() => { store.clear(); setAccount('') })

describe('계정별 저장', () => {
  it('계정마다 다른 이름으로 저장한다', () => {
    setAccount('founder1')
    expect(scoped('brieflist.reports.v1')).toBe('brieflist.reports.v1@founder1')
    setAccount('professor')
    expect(scoped('brieflist.reports.v1')).toBe('brieflist.reports.v1@professor')
  })
  it('지우기 대상은 현재 계정의 항목뿐이다', () => {
    store.set('brieflist.reports.v1@founder1', '[]')
    store.set('brieflist.reports.v1@professor', '[]')
    setAccount('professor')
    expect(ownKeys()).toEqual(['brieflist.reports.v1@professor'])
  })
  it('예전 데이터는 처음 로그인한 계정이 한 번만 넘겨받는다', () => {
    store.set('brieflist.reports.v1', '[1]')
    store.set('brieflist.draft.v2.local', '{}')
    adoptLegacyData('founder1')
    expect(store.get('brieflist.reports.v1@founder1')).toBe('[1]')
    expect(store.get('brieflist.draft.v2@founder1')).toBe('{}')
    expect(store.has('brieflist.reports.v1')).toBe(false)
    adoptLegacyData('professor')
    expect(store.has('brieflist.reports.v1@professor')).toBe(false)
  })
})
