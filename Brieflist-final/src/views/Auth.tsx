import { useState } from 'react'
import { supabase } from '../lib/supabase'

// 누구나 가입 신청을 할 수 있지만, 관리자가 승인해야 사용할 수 있다(승인 여부는 서버가 확인한다).
export default function Auth() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setMessage('')
    const { data, error } = mode === 'in'
      ? await supabase!.auth.signInWithPassword({ email, password })
      : await supabase!.auth.signUp({ email, password })
    setBusy(false)
    if (error) setMessage(mode === 'in' ? '이메일 또는 비밀번호를 확인해 주세요.' : `가입하지 못했습니다: ${error.message}`)
    else if (mode === 'up' && !data.session) setMessage('확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.')
  }

  return (
    <div className="auth">
      <form className="card" onSubmit={submit}>
        <div className="logo dark"><span className="mark">B</span><div><b>Brieflist</b><small>Collect. Pick. Brief.</small></div></div>
        <h1>{mode === 'in' ? '로그인' : '회원가입'}</h1>
        <label>이메일<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>비밀번호<input type="password" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {message && <div className="banner warn" role="alert">{message}</div>}
        <button className="primary" disabled={busy}>{busy ? '처리 중…' : mode === 'in' ? '로그인' : '가입 신청'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMessage('') }}>
          {mode === 'in' ? '계정이 없으면 회원가입' : '이미 계정이 있으면 로그인'}
        </button>
        {mode === 'up' && <p className="muted small">가입 후 관리자의 승인이 있어야 사용할 수 있습니다.</p>}
      </form>
    </div>
  )
}
