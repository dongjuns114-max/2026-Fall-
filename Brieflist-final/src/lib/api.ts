import { supabase } from './supabase'

export const ACCESS_KEY = 'brieflist.access'
export const USER_KEY = 'brieflist.user'
export const ROLE_KEY = 'brieflist.role'
export const PLAN_KEY = 'brieflist.plan'

// 배포본 토큰: "아이디:비밀번호"(각각 인코딩). 예전에 비밀번호만 넣고 들어온 탭은 그대로 동작한다.
function accessToken() {
  const pw = encodeURIComponent(sessionStorage.getItem(ACCESS_KEY) ?? '')
  const id = sessionStorage.getItem(USER_KEY)
  return id ? `${encodeURIComponent(id)}:${pw}` : pw
}

export function signOut() {
  for (const k of [ACCESS_KEY, USER_KEY, ROLE_KEY, PLAN_KEY]) sessionStorage.removeItem(k)
  window.location.reload()
}

export class ApiError extends Error {
  status: number
  pending: boolean
  constructor(message: string, status: number, pending = false) {
    super(message)
    this.status = status
    this.pending = pending
  }
}

export async function postApi<T>(path: string, body: unknown): Promise<T> {
  const token = supabase
    ? (await supabase.auth.getSession()).data.session?.access_token
    : accessToken()
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  const json = (await res.json().catch(() => null)) as (T & { error?: string; pending?: boolean }) | null
  if (!res.ok || !json) throw new ApiError(json?.error ?? `서버 응답 오류 (${res.status})`, res.status, !!json?.pending)
  return json
}
