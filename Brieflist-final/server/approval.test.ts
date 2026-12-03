import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  users: {} as Record<string, { id: string; email: string; app_metadata: Record<string, unknown> }>,
  updates: [] as unknown[],
  inserts: [] as unknown[],
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: async (token: string) => (h.users[token] ? { data: { user: h.users[token] }, error: null } : { data: { user: null }, error: { message: 'bad' } }),
      admin: {
        listUsers: async () => ({ data: { users: Object.values(h.users).map((u) => ({ ...u, created_at: '2026-12-02T00:00:00Z', last_sign_in_at: null })) }, error: null }),
        updateUserById: async (id: string, attrs: unknown) => { h.updates.push([id, attrs]); return { data: { user: { email: 'x@example.com' } }, error: null } },
      },
    },
    from: () => ({ insert: async (row: unknown) => { h.inserts.push(row); return { error: null } } }),
  }),
}))

import { handleAdmin, handleCollect, handleLogin } from './handlers.js'

const env = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'k', SUPABASE_SERVICE_ROLE_KEY: 's', APP_ADMINS: 'boss@example.com' }
const ID = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  h.updates.length = 0
  h.inserts.length = 0
  h.users = {
    waiting: { id: ID, email: 'new@example.com', app_metadata: {} },
    okay: { id: '22222222-2222-4222-8222-222222222222', email: 'prof@example.com', app_metadata: { approved: true } },
    boss: { id: '33333333-3333-4333-8333-333333333333', email: 'Boss@Example.com', app_metadata: {} },
  }
})

describe('가입 승인제', () => {
  it('가입만 한 계정은 승인 대기로 막는다', async () => {
    const out = await handleLogin({}, 'Bearer waiting', env, false)
    expect(out.status).toBe(403)
    expect(JSON.stringify(out.json)).toContain('"pending":true')
    const feeds = { feeds: [{ id: '1', name: 'a', url: 'https://www.bok.or.kr/portal/bbs/P0000559/news.rss?menuNo=200690' }] }
    expect((await handleCollect(feeds, 'Bearer waiting', env, false)).status).toBe(403)
  })
  it('승인된 계정과 관리자 이메일은 들어간다', async () => {
    expect((await handleLogin({}, 'Bearer okay', env, false)).status).toBe(200)
    const boss = await handleLogin({}, 'Bearer boss', env, false)
    expect(boss.status).toBe(200)
    expect(JSON.stringify(boss.json)).toContain('"admin":true')
  })
  it('잘못된 토큰과 토큰 없음은 거부', async () => {
    expect((await handleLogin({}, 'Bearer nope', env, false)).status).toBe(401)
    expect((await handleLogin({}, undefined, env, false)).status).toBe(401)
  })
  it('접속 기록을 저장소에 남긴다', async () => {
    await handleLogin({}, 'Bearer okay', env, false)
    expect(JSON.stringify(h.inserts)).toContain('prof@example.com')
  })
})

describe('승인 관리', () => {
  it('관리자만 목록을 보고 승인한다', async () => {
    expect((await handleAdmin({ action: 'users' }, 'Bearer okay', env, false)).status).toBe(403)
    expect((await handleAdmin({ action: 'users' }, 'Bearer waiting', env, false)).status).toBe(403)
    const list = await handleAdmin({ action: 'users' }, 'Bearer boss', env, false)
    expect(list.status).toBe(200)
    expect(JSON.stringify(list.json)).toContain('new@example.com')
    const ok = await handleAdmin({ action: 'approve', userId: ID }, 'Bearer boss', env, false)
    expect(ok.status).toBe(200)
    expect(h.updates).toEqual([[ID, { app_metadata: { approved: true } }]])
  })
  it('대상이 올바르지 않으면 거부', async () => {
    expect((await handleAdmin({ action: 'approve', userId: 'not-a-uuid' }, 'Bearer boss', env, false)).status).toBe(400)
    expect((await handleAdmin({ action: 'approve' }, 'Bearer boss', env, false)).status).toBe(400)
  })
  it('서버 전용 키가 없으면 승인하지 못한다', async () => {
    const noKey = { ...env, SUPABASE_SERVICE_ROLE_KEY: undefined }
    expect((await handleAdmin({ action: 'approve', userId: ID }, 'Bearer boss', noKey, false)).status).toBe(400)
  })
})
