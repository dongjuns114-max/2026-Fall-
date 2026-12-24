import { createHash, timingSafeEqual } from 'node:crypto'
// /api/collect 의 본체. Vercel 함수와 로컬 개발 서버가 함께 쓴다.
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { PRESS_FEEDS, PUBLIC_FEEDS } from '../src/data/publicFeeds.js'
import { searchDart } from './dart.js'
import { searchNaver } from './naver.js'
import { decodeFeed, parseFeed, type ParsedFeed } from './rss.js'
import { safeFetch } from './safeFetch.js'
import { apply as applyWallet, initial, lastSerial, markSerial, open as openWallet, seal as sealWallet, walletSecret } from './wallet.js'

export interface ApiResult {
  status: number
  json: unknown
}

type Env = Record<string, string | undefined>

const fail = (status: number, error: string): ApiResult => ({ status, json: { error } })

// 배포한 서버는 닫혀 있는 것이 기본이다. Supabase가 설정되면 로그인한 계정, 아니면 접속 비밀번호(APP_PASSWORD)를 확인한다.
// 로컬 개발 서버는 이 PC에서만 열리므로 확인하지 않는다.
const MIN_PASSWORD = 8

const sameSecret = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

export interface Who { user: string; admin: boolean }
type Auth = { denied: ApiResult } | { who: Who }

export const GUEST = 'guest'
export const GUEST_TOKENS = 30
const GUEST_LIMIT = 100 // 10분 동안 둘러보기 전체가 수집할 수 있는 횟수(서버 인스턴스별)
let guestHits: number[] = []
function guestBusy(now = Date.now()) {
  guestHits = guestHits.filter((t) => now - t < 10 * 60_000)
  if (guestHits.length >= GUEST_LIMIT) return true
  guestHits.push(now)
  return false
}

const adminIds = (env: Env) => (env.APP_ADMINS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)

// APP_USERS 는 {"아이디":"비밀번호"} 형식의 JSON이다. 형식이 틀리거나 짧은 비밀번호가 있으면 닫는다.
function parseUsers(raw: string | undefined): Record<string, string> | 'invalid' | null {
  if (!raw?.trim()) return null
  try {
    const data = JSON.parse(raw) as unknown
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 'invalid'
    const entries = Object.entries(data as Record<string, unknown>)
    const bad = entries.some(([id, pw]) => !/^[\p{L}\p{N}_.@-]{1,30}$/u.test(id) || typeof pw !== 'string' || pw.length < MIN_PASSWORD)
    return !entries.length || bad ? 'invalid' : (Object.fromEntries(entries) as Record<string, string>)
  } catch {
    return 'invalid'
  }
}

// 접속 기록. 아이디·시각·동작 종류만 남기고 검색어와 기사 내용은 남기지 않는다.
// 메모리 기록은 서버가 다시 시작되거나 나뉘어 돌면 사라진다. 같은 내용이 서버 로그(Vercel Logs)에도 한 줄씩 찍힌다.
export interface LogEntry { t: string; user: string; action: string; detail?: string }
const accessLog: LogEntry[] = []

// 관리자 권한이 필요한 Supabase 작업(승인, 영구 기록)은 서버 전용 키로만 한다. 이 키는 화면 코드에 넣지 않는다.
function serviceClient(env: Env) {
  const url = env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null
}

async function record(env: Env, user: string, action: string, detail?: string, isDev = false) {
  if (isDev) return
  const entry: LogEntry = { t: new Date().toISOString(), user, action, ...(detail ? { detail } : {}) }
  accessLog.unshift(entry)
  accessLog.length = Math.min(accessLog.length, 200)
  console.log(JSON.stringify({ brieflist: 'access', ...entry }))
  try {
    await serviceClient(env)?.from('access_log').insert({ username: user, action, detail: detail ?? null })
  } catch { /* 기록 실패가 사용을 막지 않게 한다 */ }
}

async function authenticate(authorization: string | undefined, env: Env, isDev: boolean): Promise<Auth> {
  const url = env.VITE_SUPABASE_URL
  const anon = env.VITE_SUPABASE_ANON_KEY
  // 설정이 반만 되어 있으면 실수로 열리지 않게 닫는다.
  if (!url !== !anon) return { denied: fail(503, '서버의 로그인 설정이 완전하지 않습니다.') }
  const token = authorization?.replace(/^Bearer\s+/i, '') ?? ''
  if (url && anon) {
    if (!token) return { denied: fail(401, '로그인이 필요합니다.') }
    const { data, error } = await createClient(url, anon).auth.getUser(token)
    if (error || !data.user) return { denied: fail(401, '로그인이 만료됐습니다. 다시 로그인해 주세요.') }
    const name = data.user.email ?? data.user.id
    const admin = adminIds(env).some((a) => a.toLowerCase() === name.toLowerCase())
    // 가입만 한 계정은 관리자가 승인(app_metadata.approved)하기 전까지 쓸 수 없다. app_metadata 는 서버 전용 키로만 바꿀 수 있다.
    if (!admin && data.user.app_metadata?.approved !== true) {
      return { denied: { status: 403, json: { error: '관리자의 승인을 기다리는 중입니다. 승인되면 다시 접속해 주세요.', pending: true } } }
    }
    return { who: { user: name, admin } }
  }
  if (isDev) return { who: { user: 'dev', admin: true } }

  // 평가자용 둘러보기. GUEST_ACCESS=on 일 때만 비밀번호 없이 들어올 수 있고 관리자 권한은 없다.
  if (env.GUEST_ACCESS === 'on' && token === `${GUEST}:${GUEST}`) return { who: { user: GUEST, admin: false } }

  const users = parseUsers(env.APP_USERS)
  if (users === 'invalid') return { denied: fail(503, `서버의 계정 설정(APP_USERS)이 올바르지 않습니다. 비밀번호는 ${MIN_PASSWORD}자 이상이어야 합니다.`) }
  if (!users && (env.APP_PASSWORD ?? '').length < MIN_PASSWORD) {
    return { denied: fail(503, `서버에 계정(APP_USERS) 또는 접속 비밀번호(${MIN_PASSWORD}자 이상)가 설정되지 않았습니다.`) }
  }

  // 토큰은 "아이디:비밀번호"를 각각 인코딩한 값이다(헤더에는 한글 등을 담을 수 없다). 예전 방식은 비밀번호만 보낸다.
  const sep = token.indexOf(':')
  let id = ''
  let given = ''
  try {
    id = sep < 0 ? '' : decodeURIComponent(token.slice(0, sep))
    given = decodeURIComponent(sep < 0 ? token : token.slice(sep + 1))
  } catch { /* 잘못된 값은 불일치로 처리 */ }

  if (users) {
    const known = has(users, id)
    // 없는 아이디도 같은 비교를 거쳐 응답 시간으로 아이디 존재를 알 수 없게 한다.
    if (sameSecret(given, known ? users[id] : '') && known) return { who: { user: id, admin: adminIds(env).includes(id) } }
  } else if (sameSecret(given, env.APP_PASSWORD ?? '')) {
    return { who: { user: '(공용)', admin: false } }
  }
  await new Promise((r) => setTimeout(r, 800)) // 반복 추측을 느리게 한다.
  await record(env, '?', 'denied') // 틀린 값에는 비밀번호가 섞여 있을 수 있어 입력한 아이디는 남기지 않는다.
  return { denied: fail(401, users ? '아이디 또는 비밀번호가 맞지 않습니다.' : '비밀번호가 맞지 않습니다.') }
}

export async function handleLogin(_body: unknown, authorization: string | undefined, env: Env, isDev: boolean): Promise<ApiResult> {
  const auth = await authenticate(authorization, env, isDev)
  if ('denied' in auth) return auth.denied
  await record(env, auth.who.user, 'login', undefined, isDev)
  return { status: 200, json: { ok: true, user: auth.who.user, admin: auth.who.admin, tokens: tokensFor(auth.who, env) } }
}

// 계정별 내보내기 토큰 지급량. APP_TOKENS 는 {"아이디":개수} JSON이다. 관리자는 무제한, 적혀 있지 않은 계정은 기본 10개.
export const DEFAULT_TOKENS = 10
export function tokensFor(who: Who, env: Env): 'unlimited' | number {
  if (who.admin) return 'unlimited'
  try {
    const data = JSON.parse(env.APP_TOKENS || '{}') as Record<string, unknown>
    const n = has(data, who.user) ? data[who.user] : undefined
    if (n === 'unlimited') return 'unlimited'
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0) return Math.floor(n)
  } catch { /* 형식이 틀리면 기본값 */ }
  return who.user === GUEST ? GUEST_TOKENS : DEFAULT_TOKENS
}

// 토큰 잔액. 서버가 서명한 잔액만 인정하므로 브라우저에서 숫자를 고쳐도 소용없다.
const WalletBody = z.object({
  action: z.enum(['sync', 'spend', 'refund', 'buy-tokens', 'buy-pass']),
  wallet: z.string().max(2000).optional(),
  what: z.string().max(60).optional(),
})

export async function handleWallet(body: unknown, authorization: string | undefined, env: Env, isDev: boolean): Promise<ApiResult> {
  const auth = await authenticate(authorization, env, isDev)
  if ('denied' in auth) return auth.denied
  const parsed = WalletBody.safeParse(body)
  if (!parsed.success) return fail(400, '요청 형식이 올바르지 않습니다.')
  const { action, wallet, what } = parsed.data
  const user = auth.who.user

  const grant = tokensFor(auth.who, env)
  if (grant === 'unlimited') return { status: 200, json: { ok: true, unlimited: true, balance: 0, wallet: null } }

  const secret = walletSecret(env, isDev)
  if (!secret) return fail(503, '서버에 잔액 서명 설정이 없습니다.')

  let state = wallet ? openWallet(wallet, secret, user) : null
  if (wallet && !state) return fail(409, '잔액 기록이 올바르지 않습니다. 화면을 새로고침해 주세요.')
  if (state) {
    const last = user === GUEST ? undefined : lastSerial(user)
    if (last !== undefined && state.n < last) return fail(409, '오래된 잔액 기록입니다. 화면을 새로고침해 주세요.')
  } else {
    // 기록이 없을 때만 처음 지급량을 준다. 이 서버가 이미 지급한 계정은 0으로 시작한다.
    state = initial(user, user === GUEST || lastSerial(user) === undefined ? grant : 0)
  }

  const { state: next, ok } = applyWallet(state, action)
  markSerial(user, next.n)
  if (action === 'spend' && ok) await record(env, user, 'export', (what ?? '').slice(0, 60), isDev)
  return {
    status: 200,
    json: { ok, unlimited: false, balance: next.b, passUntil: next.p ?? null, wallet: sealWallet(next, secret) },
  }
}

const ALLOWED = () => [...PUBLIC_FEEDS, ...PRESS_FEEDS]

export async function handleAdmin(body: unknown, authorization: string | undefined, env: Env, isDev: boolean): Promise<ApiResult> {
  const auth = await authenticate(authorization, env, isDev)
  if ('denied' in auth) return auth.denied
  if (!auth.who.admin) return fail(403, '관리자만 볼 수 있습니다.')
  const parsed = z.object({ action: z.enum(['status', 'check', 'log', 'users', 'approve', 'revoke']), userId: z.uuid().optional() }).safeParse(body)
  if (!parsed.success) return fail(400, '요청이 올바르지 않습니다.')
  const svc = serviceClient(env)

  if (parsed.data.action === 'log') {
    if (svc) {
      const { data, error } = await svc.from('access_log').select('t, username, action, detail').order('t', { ascending: false }).limit(100)
      if (!error && data) return { status: 200, json: { stored: true, entries: data.map((r) => ({ t: r.t, user: r.username, action: r.action, detail: r.detail ?? undefined })) } }
    }
    return { status: 200, json: { stored: false, entries: accessLog.slice(0, 100) } }
  }

  if (parsed.data.action === 'users') {
    if (!svc) return fail(400, '서버에 SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다.')
    const { data, error } = await svc.auth.admin.listUsers({ page: 1, perPage: 200 })
    if (error) return fail(502, '가입자 목록을 읽지 못했습니다.')
    const users = data.users.map((u) => ({
      id: u.id, email: u.email ?? '', createdAt: u.created_at, lastSignInAt: u.last_sign_in_at ?? null,
      approved: u.app_metadata?.approved === true, admin: adminIds(env).some((a) => a.toLowerCase() === (u.email ?? '').toLowerCase()),
    }))
    return { status: 200, json: { users: users.sort((a, b) => Number(a.approved) - Number(b.approved) || b.createdAt.localeCompare(a.createdAt)) } }
  }

  if (parsed.data.action === 'approve' || parsed.data.action === 'revoke') {
    if (!svc) return fail(400, '서버에 SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다.')
    if (!parsed.data.userId) return fail(400, '대상 계정이 필요합니다.')
    const approved = parsed.data.action === 'approve'
    const { data, error } = await svc.auth.admin.updateUserById(parsed.data.userId, { app_metadata: { approved } })
    if (error) return fail(502, '승인 상태를 바꾸지 못했습니다.')
    await record(env, auth.who.user, approved ? 'approve' : 'revoke', data.user?.email ?? parsed.data.userId, isDev)
    return { status: 200, json: { ok: true } }
  }

  if (parsed.data.action === 'status') {
  const users = parseUsers(env.APP_USERS)
    const accounts = users && users !== 'invalid' ? Object.keys(users).map((id) => ({ id, admin: adminIds(env).includes(id) })) : []
    const mode = env.VITE_SUPABASE_URL ? 'Supabase 계정(가입 승인제)' : users === 'invalid' ? '계정 설정 오류' : users ? '아이디별 계정' : env.APP_PASSWORD ? '공용 비밀번호' : isDev ? '개발 모드' : '설정 없음'
    return {
      status: 200,
      json: { mode, supabase: !!env.VITE_SUPABASE_URL, serviceKey: !!env.SUPABASE_SERVICE_ROLE_KEY, accounts, dartKey: !!env.DART_API_KEY, naverKey: !!(env.NAVER_API_KEY_ID && env.NAVER_API_KEY_SECRET), sourceCount: ALLOWED().length },
    }
  }

  // 점검: 허용한 소스를 지금 실제로 읽어 본다(캐시 없이). 키 값은 돌려주지 않는다.
  const day = (offset: number) => new Date(Date.now() - offset).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }).replaceAll('-', '')
  const feeds = await Promise.all(
    ALLOWED().map(async (f) => {
      try {
        const { feed } = await readFeed(f.url, false)
        const newest = feed.items.map((i) => i.publishedAt).sort().pop()
        return { name: f.name, ok: true, count: feed.items.length, newest }
      } catch (e) {
        return { name: f.name, ok: false, error: (e as Error).message, count: 0 }
      }
    }),
  )
  const dart = env.DART_API_KEY
    ? await readDart({ from: day(86400_000), to: day(0) }, env.DART_API_KEY, false)
        .then((r) => ({ name: 'DART 전자공시 (최근 2일)', ok: true, count: r.items.length }))
        .catch((e: Error) => ({ name: 'DART 전자공시 (최근 2일)', ok: false, error: e.message, count: 0 }))
    : { name: 'DART 전자공시', ok: false, error: '인증키가 설정되지 않았습니다.', count: 0 }
  return { status: 200, json: { checks: [...feeds, dart] } }
}

const CollectBody = z.object({
  feeds: z.array(z.object({ id: z.string().max(80), name: z.string().max(80), url: z.string().max(500) })).min(1).max(20),
  // 네이버 검색에 쓰는 검색어. 호출 수를 줄이기 위해 5개까지만 받는다.
  keywords: z.array(z.string().min(1).max(50)).max(5).default([]),
  // DART 공시 검색 기간(접수일)과 공시 유형
  from: z.string().regex(/^\d{8}$/).optional(),
  to: z.string().regex(/^\d{8}$/).optional(),
  dartType: z.string().regex(/^[A-J]$/).optional(),
})

const PUBLIC_URLS = new Set([...PUBLIC_FEEDS, ...PRESS_FEEDS].map((f) => f.url))

// 배포본에서는 반복 호출이 공공기관 서버로 그대로 가지 않게 5분 동안 결과를 재사용한다.
const cache = new Map<string, { at: number; feed: ParsedFeed }>()

// 같은 공시 조회가 반복되면 DART 호출 한도를 아끼려고 5분 동안 재사용한다.
// 서버 인스턴스마다 따로 보관하므로 호출 횟수 제한은 아니다.
const dartCache = new Map<string, { at: number; value: Awaited<ReturnType<typeof searchDart>> }>()

async function readDart(query: Parameters<typeof searchDart>[0], key: string, useCache: boolean) {
  const id = `${query.from}-${query.to}-${query.type ?? ''}`
  const hit = useCache ? dartCache.get(id) : undefined
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.value
  const value = await searchDart(query, key)
  if (useCache) {
    if (dartCache.size >= 20) dartCache.clear()
    dartCache.set(id, { at: Date.now(), value })
  }
  return value
}

const STALE_LIMIT = 6 * 60 * 60_000

// 매체 연결이 잠깐 끊기는 경우가 있어 한 번 더 시도하고, 그래도 안 되면 6시간 안에 받아 둔 결과를 알리고 보여 준다.
async function readFeed(url: string, useCache: boolean): Promise<{ feed: ParsedFeed; staleAt?: number }> {
  const hit = useCache ? cache.get(url) : undefined
  if (hit && Date.now() - hit.at < 5 * 60_000) return { feed: hit.feed }
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await safeFetch(url)
      const feed = parseFeed(decodeFeed(res.body, res.contentType))
      if (useCache) cache.set(url, { at: Date.now(), feed })
      return { feed }
    } catch (e) {
      if (attempt < 2) continue
      if (hit && Date.now() - hit.at < STALE_LIMIT) return { feed: hit.feed, staleAt: hit.at }
      throw e
    }
  }
}

export async function handleCollect(body: unknown, authorization: string | undefined, env: Env, isDev: boolean): Promise<ApiResult> {
  const auth = await authenticate(authorization, env, isDev)
  if ('denied' in auth) return auth.denied
  const parsed = CollectBody.safeParse(body)
  if (!parsed.success) return fail(400, '소스는 1개 이상 20개 이하로 보내 주세요.')
  if (auth.who.user === GUEST && guestBusy()) return fail(429, '둘러보기 요청이 잠시 많습니다. 몇 분 뒤에 다시 시도해 주세요.')
  await record(env, auth.who.user, 'collect', `소스 ${parsed.data.feeds.length}곳${parsed.data.feeds.some((f) => f.url === 'dart:list') ? ' · 공시' : ''}`, isDev)

  // 배포본은 이용 조건 위험을 줄이려고 정해 둔 주소만 수집하고, 제목·링크·시각만 돌려준다.
  const deployed = !isDev
  if (deployed && !parsed.data.feeds.every((f) => PUBLIC_URLS.has(f.url) || f.url === 'dart:list')) {
    return fail(403, '배포한 주소에서는 목록에 있는 소스만 수집할 수 있습니다.')
  }

  // 한 소스가 실패해도 나머지는 돌려주고, 실패는 숨기지 않고 알린다.
  const naver = async (f: { id: string; name: string }) => {
    const { NAVER_API_KEY_ID: id, NAVER_API_KEY_SECRET: secret } = env
    const failed = (error: string) => [{ id: f.id, name: f.name, ok: false as const, error, items: [] }]
    if (!id || !secret) return failed('서버에 네이버 API 키가 설정되지 않았습니다.')
    if (!parsed.data.keywords.length) return failed('네이버 검색은 관심 키워드가 필요합니다.')
    // 검색어마다 결과를 따로 돌려줘야 어느 검색어에서 누락됐는지 알릴 수 있다.
    return Promise.all(
      parsed.data.keywords.map(async (q) => {
        const base = { id: f.id, name: `네이버 검색 '${q}'`, searched: true }
        try {
          return { ...base, ok: true as const, items: await searchNaver(q, id, secret) }
        } catch (e) {
          return { ...base, ok: false as const, error: (e as Error).message, items: [] }
        }
      }),
    )
  }

  const dart = async (f: { id: string; name: string }) => {
    const base = { id: f.id, name: f.name, searched: false, dateOnly: true }
    const failed = (error: string) => ({ ...base, ok: false as const, error, items: [] })
    if (!env.DART_API_KEY) return failed('서버에 DART 인증키가 설정되지 않았습니다.')
    const { from, to, dartType } = parsed.data
    if (!from || !to) return failed('조회 기간이 필요합니다.')
    try {
      const { items, truncated } = await readDart({ from, to, type: dartType }, env.DART_API_KEY, deployed)
      return { ...base, ok: true as const, items, truncated }
    } catch (e) {
      return failed((e as Error).message)
    }
  }

  // 같은 주소를 여러 번 넣어 작업을 늘리지 못하게 한 번만 읽는다.
  const feeds = [...new Map(parsed.data.feeds.map((f) => [f.url, f])).values()]
  const results = await Promise.all(
    feeds.map(async (f) => {
      if (f.url === 'naver:search') return naver(f)
      if (f.url === 'dart:list') return dart(f)
      try {
        const { feed, staleAt } = await readFeed(f.url, deployed)
        const items = feed.items.slice(0, 100).map((i) => (deployed ? { ...i, summary: '' } : i))
        return { id: f.id, name: f.name, ok: true as const, title: feed.title, items, ...(staleAt ? { staleAt: new Date(staleAt).toISOString() } : {}) }
      } catch (e) {
        return { id: f.id, name: f.name, ok: false as const, error: (e as Error).message, items: [] }
      }
    }),
  )
  return { status: 200, json: { results: results.flat() } }
}
