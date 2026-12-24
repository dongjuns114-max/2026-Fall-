// 배포본 로그인 화면. 확인은 서버가 한다. 입력한 값은 이 탭을 닫으면 지워진다.
import { useEffect, useRef, useState } from 'react'
import { ACCESS_KEY, PLAN_KEY, ROLE_KEY, USER_KEY, postApi } from '../lib/api'

export default function Gate({ onPass }: { onPass: () => void }) {
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const enter = async (user: string, pw: string) => {
    setBusy(true); setMessage('')
    try {
      sessionStorage.setItem(USER_KEY, user)
      sessionStorage.setItem(ACCESS_KEY, pw)
      const me = await postApi<{ admin?: boolean; tokens?: number | 'unlimited' }>('/api/login', {})
      sessionStorage.setItem(ROLE_KEY, me.admin ? 'admin' : '')
      sessionStorage.setItem(PLAN_KEY, String(me.tokens ?? 0))
      onPass()
    } catch (err) {
      for (const k of [ACCESS_KEY, USER_KEY, ROLE_KEY, PLAN_KEY]) sessionStorage.removeItem(k)
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    void enter(id.trim(), password)
  }
  const guest = () => enter('guest', 'guest')

  // 주소에 ?guest 가 붙어 있으면 로그인 화면 없이 바로 둘러보기로 들어간다.
  const auto = useRef(false)
  useEffect(() => {
    if (auto.current || !new URLSearchParams(window.location.search).has('guest')) return
    auto.current = true
    void guest()
  })

  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <div className="logo"><span className="mark">B</span><b>Brieflist</b></div>
        <h1>로그인</h1>
        <label>아이디<input required autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} /></label>
        <label>비밀번호<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {message && <div className="banner warn" role="alert">{message}</div>}
        <button className="primary" disabled={busy}>{busy ? '확인 중…' : '들어가기'}</button>
        <button type="button" disabled={busy} onClick={() => void guest()}>로그인 없이 둘러보기</button>
        <p className="muted small">접속기록(아이디, 로그기록)이 남습니다. 신규 등록 인원은 관리자에게 문의해주세요. dongjun114@korea.ac.kr</p>
      </form>
    </div>
  )
}
