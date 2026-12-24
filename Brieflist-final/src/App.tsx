import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Feed, Report } from './types'
import { repo } from './lib/repo'
import { supabase } from './lib/supabase'
import { useDraft } from './useDraft'
import Auth from './views/Auth'
import Gate from './views/Gate'
import { ACCESS_KEY, ApiError, PLAN_KEY, ROLE_KEY, USER_KEY, postApi, signOut } from './lib/api'
import Admin from './views/Admin'
import Intro from './views/Intro'
import Plan from './views/Plan'
import { label as walletLabel, spendToken, useWallet } from './lib/tokens'
import { adoptLegacyData, setAccount } from './lib/scope'
import Workspace from './views/Workspace'
import Archive from './views/Archive'
import Sources from './views/Sources'
import Editor, { ArticlePages } from './views/Editor'
import PrintSheet from './PrintSheet'
import { ReportBody } from './views/Archive'
import { articleId } from './data/rssSource'
import { isWebUrl } from './lib/backup'
import { reportTitle } from './lib/reportDoc'
import type { CleanedArticle } from './lib/articleDoc'
import Icon from './Icon'
import './App.css'

type View = 'work' | 'archive' | 'sources' | 'clean' | 'admin' | 'intro' | 'plan'
export type Say = (text: string, bad?: boolean) => void

const NAV: { key: View; label: string; icon: 'inbox' | 'archive' | 'rss' | 'paste' | 'shield' | 'info' | 'coin' }[] = [
  { key: 'intro', label: '소개', icon: 'info' },
  { key: 'work', label: '브리핑 작성', icon: 'inbox' },
  { key: 'archive', label: '아카이브', icon: 'archive' },
  { key: 'sources', label: '매체 관리', icon: 'rss' },
  { key: 'clean', label: '기사 정리', icon: 'paste' },
  { key: 'plan', label: '토큰·요금제', icon: 'coin' },
  { key: 'admin', label: '관리', icon: 'shield' },
]
// 관리 메뉴는 화면에서만 숨기며, 실제 권한은 서버가 확인한다.
const canAdmin = () => import.meta.env.DEV || sessionStorage.getItem(ROLE_KEY) === 'admin'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!supabase)
  // 배포본에서 계정 로그인이 없으면 접속 비밀번호를 받는다.
  const [passed, setPassed] = useState(() => !import.meta.env.PROD || !!supabase || !!sessionStorage.getItem(ACCESS_KEY))

  // Supabase 계정은 로그인만으로는 부족하고 서버가 승인 여부를 확인한다.
  const [approval, setApproval] = useState<'checking' | 'ok' | 'pending' | 'error'>('checking')
  const [approvalError, setApprovalError] = useState('')
  const userId = session?.user.id
  const checkApproval = useCallback(async () => {
    try {
      const me = await postApi<{ admin?: boolean; tokens?: number | 'unlimited' }>('/api/login', {})
      sessionStorage.setItem(ROLE_KEY, me.admin ? 'admin' : '')
      sessionStorage.setItem(PLAN_KEY, String(me.tokens ?? 0))
      setApproval('ok')
    } catch (e) {
      setApprovalError((e as Error).message)
      setApproval(e instanceof ApiError && e.pending ? 'pending' : 'error')
    }
  }, [])
  useEffect(() => {
    if (userId) void checkApproval()
  }, [userId, checkApproval])

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!authReady) return <div className="splash">불러오는 중…</div>
  if (supabase && !session) return <Auth />
  if (supabase && approval !== 'ok') {
    return (
      <div className="auth">
        <div className="card">
          <div className="logo dark"><span className="mark">B</span><div><b>Brieflist</b></div></div>
          <h1>{approval === 'pending' ? '승인 대기 중' : approval === 'checking' ? '확인 중…' : '접속할 수 없습니다'}</h1>
          {approval !== 'checking' && <p>{approvalError}</p>}
          <div className="row">
            <button className="primary" onClick={() => { setApproval('checking'); void checkApproval() }} disabled={approval === 'checking'}>다시 확인</button>
            <button onClick={() => { sessionStorage.removeItem(ROLE_KEY); void supabase!.auth.signOut() }}>로그아웃</button>
          </div>
        </div>
      </div>
    )
  }
  if (!passed) return <Gate onPass={() => setPassed(true)} />
  // 계정이 바뀌면 화면 상태를 새로 만든다.
  // 저장 공간을 계정별로 나눈다. 로그인 없이 쓰는 로컬 개발에서는 나누지 않는다.
  const account = supabase ? (session?.user.id ?? '') : import.meta.env.PROD ? (sessionStorage.getItem(USER_KEY) ?? '') : ''
  setAccount(account)
  adoptLegacyData(account)
  return <Shell key={account || 'local'} userId={account || 'local'} email={session?.user.email} />
}

function Shell({ userId, email }: { userId: string; email?: string }) {
  // 링크로 들어오면 항상 소개부터 보여 준다.
    const [view, setView] = useState<View>('intro')
  const [reports, setReports] = useState<Report[]>([])
  const [feeds, setFeeds] = useState<Feed[]>([])
  const [ready, setReady] = useState(false)
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null)
  const [printing, setPrinting] = useState<{ report: Report } | { articles: CleanedArticle[] } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const draft = useDraft(userId)
  const wallet = useWallet()
  // PDF 저장은 인쇄 화면을 열기 전에 토큰을 쓴다.
  const startPrint = async (p: NonNullable<typeof printing>) => { if (await spendToken((t, bad) => say(t, bad), 'PDF 저장')) setPrinting(p) }

  const say: Say = useCallback((text, bad = false) => {
    setToast({ text, bad })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), 4000)
  }, [])

  useEffect(() => {
    Promise.all([repo.loadReports(), repo.loadFeeds()])
      .then(([r, f]) => { setReports(r); setFeeds(f) })
      .catch((e: Error) => say(e.message, true))
      .finally(() => setReady(true))
  }, [say])

  // 정리한 기사 중 제목·매체·링크·시각만 보고에 담는다(본문은 담지 않는다).
  const addToBrief = (a: CleanedArticle) => {
    const url = a.fields.url.trim()
    if (!isWebUrl(url)) return say('원문 URL은 http 또는 https 주소여야 합니다.', true)
    if (draft.picked.some((x) => x.url === url)) return say('이미 보고에 담은 기사입니다.', true)
    const at = Date.parse((a.fields.publishedAt || a.fields.modifiedAt).replace(' ', 'T'))
    draft.setPicked((p) => [...p, {
      id: articleId(url), title: a.fields.title.trim(), outlet: a.fields.outlet.trim(), url,
      publishedAt: Number.isNaN(at) ? '' : new Date(at).toISOString(),
    }])
    say('보고에 담았습니다.')
  }

  const updateFeeds = async (next: Feed[]) => {
    try {
      await repo.saveFeeds(next)
      setFeeds(next)
    } catch (e) {
      say((e as Error).message, true)
    }
  }

  return (
    <>
      <div className="shell">
        <aside className="nav">
          <div className="logo"><span className="mark">B</span><b>Brieflist</b></div>
          <nav>
            {NAV.filter((n) => n.key !== 'admin' || canAdmin()).map((n) => (
              <button key={n.key} className={view === n.key ? 'on' : ''} aria-current={view === n.key ? 'page' : undefined} onClick={() => setView(n.key)}>
                <Icon name={n.icon} />
                <span>{n.label}</span>
                {n.key === 'work' && draft.picked.length > 0 && <span className="count">{draft.picked.length}</span>}
                {n.key === 'archive' && reports.length > 0 && <span className="count">{reports.length}</span>}
                {n.key === 'plan' && <span className="count">{walletLabel(wallet)}</span>}
              </button>
            ))}
          </nav>
          <div className="account">
            {repo.mode === 'server' ? (
              <>
                <span title={email}>{email}</span>
                <button onClick={() => { sessionStorage.removeItem(ROLE_KEY); void supabase?.auth.signOut() }}>로그아웃</button>
              </>
            ) : import.meta.env.PROD ? (
              <>
                <span>{sessionStorage.getItem(USER_KEY) || '로그인함'}</span>
                <button onClick={() => { sessionStorage.setItem('brieflist.signedOut', '1'); signOut() }}>로그아웃</button>
              </>
            ) : (
              <span>이 기기에만 저장</span>
            )}
          </div>
        </aside>

        <div className="page">
          <h1 className="sr">{NAV.find((n) => n.key === view)!.label}</h1>
          {/* 편집 중인 내용이 남도록 화면을 숨기기만 한다. */}
          <div hidden={view !== 'clean'}><Editor say={say} onPrint={(articles) => startPrint({ articles })} onAddToBrief={addToBrief} /></div>
          {!ready ? <div className="empty">불러오는 중…</div> : (
            <>
              {/* 다른 메뉴에 다녀와도 수집 결과와 조건이 남도록 숨기기만 한다. */}
              <div className="stack" hidden={view !== 'work'}><Workspace feeds={feeds} reports={reports} setReports={setReports} draft={draft} say={say} goSources={() => setView('sources')} goArchive={() => setView('archive')} /></div>
              {view === 'archive' && (
                <Archive reports={reports} feeds={feeds} say={say} onPrint={(report) => startPrint({ report })}
                  onRestore={(r, f) => { setReports(r); updateFeeds(f) }}
                  onRevise={(r) => { draft.loadReport(r); setView('work'); say('확정본을 불러왔습니다. 확정하면 수정본으로 따로 저장됩니다.') }} />
              )}
              {view === 'intro' && <Intro onStart={() => setView('work')} />}
              {view === 'plan' && <Plan say={say} />}
              {view === 'admin' && canAdmin() && <Admin say={say} />}
              {view === 'sources' && <Sources feeds={feeds} onChange={updateFeeds} say={say} />}
            </>
          )}
        </div>
      </div>
      {toast && <div className={`toast${toast.bad ? ' bad' : ''}`} role="status">{toast.text}</div>}
      {printing && 'report' in printing && (
        <PrintSheet title={reportTitle(printing.report)} brand="Brieflist 뉴스 브리핑" onDone={() => setPrinting(null)}>
          <ReportBody report={printing.report} />
        </PrintSheet>
      )}
      {printing && 'articles' in printing && (
        <PrintSheet title={printing.articles[0].fields.title || '기사 정리'} brand="Brieflist 기사 정리" onDone={() => setPrinting(null)}>
          <ArticlePages list={printing.articles} />
        </PrintSheet>
      )}
    </>
  )
}
