// 서버 관리자 화면. 서버가 관리자인지 확인하며, 비밀번호나 키 값은 받지 않는다.
import { useState } from 'react'
import { postApi } from '../lib/api'
import type { Say } from '../App'

interface Member { id: string; email: string; createdAt: string; lastSignInAt: string | null; approved: boolean; admin: boolean }
interface Status { mode: string; supabase?: boolean; serviceKey?: boolean; accounts: { id: string; admin: boolean }[]; dartKey: boolean; naverKey: boolean; sourceCount: number }
interface Check { name: string; ok: boolean; count: number; newest?: string; error?: string }
interface Entry { t: string; user: string; action: string; detail?: string }

const ACTION: Record<string, string> = { login: '로그인', collect: '수집', denied: '로그인 실패', approve: '승인', revoke: '승인 취소' }
const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

export default function Admin({ say }: { say: Say }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [checks, setChecks] = useState<Check[] | null>(null)
  const [log, setLog] = useState<Entry[] | null>(null)
  const [stored, setStored] = useState(false)
  const [members, setMembers] = useState<Member[] | null>(null)
  const [busy, setBusy] = useState('')

  const decide = async (userId: string, action: 'approve' | 'revoke') => {
    setBusy(action)
    try {
      await postApi('/api/admin', { action, userId })
      setMembers((await postApi<{ users: Member[] }>('/api/admin', { action: 'users' })).users)
      say(action === 'approve' ? '승인했습니다.' : '승인을 취소했습니다.')
    } catch (e) {
      say((e as Error).message, true)
    } finally {
      setBusy('')
    }
  }

  const run = async (action: 'status' | 'check' | 'log' | 'users') => {
    setBusy(action)
    try {
      if (action === 'status') setStatus(await postApi<Status>('/api/admin', { action }))
      if (action === 'check') setChecks((await postApi<{ checks: Check[] }>('/api/admin', { action })).checks)
      if (action === 'log') {
        const r = await postApi<{ entries: Entry[]; stored?: boolean }>('/api/admin', { action })
        setLog(r.entries); setStored(!!r.stored)
      }
      if (action === 'users') setMembers((await postApi<{ users: Member[] }>('/api/admin', { action })).users)
    } catch (e) {
      say((e as Error).message, true)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="narrow admin">
      <section className="card">
        <div className="cardhead"><h2>서버 설정</h2><span className="spacer" /><button onClick={() => run('status')} disabled={!!busy}>불러오기</button></div>
        {status ? (
          <ul className="plain">
            <li>로그인 방식: <b>{status.mode}</b></li>
            <li>계정: {status.accounts.length ? status.accounts.map((a) => `${a.id}${a.admin ? '(관리자)' : ''}`).join(', ') : '없음'}</li>
            <li>DART 인증키: <b>{status.dartKey ? '설정됨' : '없음'}</b> · 네이버 키: {status.naverKey ? '설정됨' : '없음'} · 허용 소스 {status.sourceCount}곳</li>
          </ul>
        ) : <p className="muted small">키와 비밀번호의 값은 보여 주지 않고 설정 여부만 보여 줍니다.</p>}
      </section>

      {status?.supabase && (
        <section className="card">
          <div className="cardhead"><h2>가입·승인</h2><span className="spacer" /><button onClick={() => run('users')} disabled={!!busy}>목록 불러오기</button></div>
          {members ? (
            members.length ? (
              <table className="grid">
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td>{m.email}{m.admin ? ' (관리자)' : ''}</td>
                      <td className={m.approved || m.admin ? 'okc' : 'badc'}>{m.approved || m.admin ? '승인됨' : '승인 대기'}</td>
                      <td>가입 {when(m.createdAt)}</td>
                      <td>{m.admin ? '' : m.approved
                        ? <button className="link" disabled={!!busy} onClick={() => decide(m.id, 'revoke')}>승인 취소</button>
                        : <button className="primary" disabled={!!busy} onClick={() => decide(m.id, 'approve')}>승인</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="muted small">가입한 계정이 없습니다.</p>
          ) : <p className="muted small">가입 신청을 승인해야 그 계정이 사용할 수 있습니다.{status.serviceKey ? '' : ' 서버에 SUPABASE_SERVICE_ROLE_KEY가 아직 없습니다.'}</p>}
        </section>
      )}

      <section className="card">
        <div className="cardhead"><h2>소스 점검</h2><span className="spacer" /><button onClick={() => run('check')} disabled={!!busy}>{busy === 'check' ? '점검 중…' : '지금 점검'}</button></div>
        {checks ? (
          <table className="grid">
            <tbody>
              {checks.map((c) => (
                <tr key={c.name}>
                  <td>{c.name}</td>
                  <td className={c.ok ? 'okc' : 'badc'}>{c.ok ? '정상' : '실패'}</td>
                  <td>{c.ok ? `${c.count}건${c.newest ? ` · 최근 ${when(c.newest)}` : ''}` : c.error}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted small">눌러서 모든 소스가 지금 읽히는지 확인하세요.</p>}
      </section>

      <section className="card">
        <div className="cardhead"><h2>접속 기록</h2><span className="spacer" /><button onClick={() => run('log')} disabled={!!busy}>새로고침</button></div>
        {log ? (
          log.length ? (
            <table className="grid">
              <tbody>
                {log.map((e, i) => (
                  <tr key={i}><td>{when(e.t)}</td><td>{e.user}</td><td>{ACTION[e.action] ?? e.action}</td><td>{e.detail}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted small">아직 기록이 없습니다.</p>
        ) : null}
        <p className="muted small">
          {stored ? '아이디·시각·동작만 남기며 서버 저장소에 계속 보관됩니다.' : '아이디·시각·동작만 남깁니다. 이 목록은 서버가 다시 시작되면 사라질 수 있고, 같은 내용이 Vercel의 Logs 화면에도 찍힙니다.'}
        </p>
      </section>
    </div>
  )
}
