import { useState } from 'react'
import type { Feed } from '../types'
import type { Say } from '../App'
import type { FeedResult } from '../data/rssSource'
import { postApi } from '../lib/api'
import { DEFAULT_PRESS } from '../data/publicFeeds'
import { copyText } from '../lib/briefing'
import { ADMIN_EMAIL } from '../data/contact'

const NAVER_URL = 'naver:search'


export default function Sources({ feeds, onChange, say }: { feeds: Feed[]; onChange: (f: Feed[]) => Promise<void>; say: Say }) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const naver = feeds.find((f) => f.url === NAVER_URL)
  const rss = feeds.filter((f) => f.url !== NAVER_URL)

  // 켜기 전에 서버의 키로 실제 검색이 되는지 확인한다.
  const toggleNaver = async () => {
    if (naver) return onChange(rss)
    setBusy(true)
    try {
      const source = { id: 'naver', name: '네이버 뉴스 검색', url: NAVER_URL }
      const { results } = await postApi<{ results: FeedResult[] }>('/api/collect', { feeds: [source], keywords: ['뉴스'] })
      if (!results[0]?.ok) throw new Error(results[0]?.error ?? '응답이 없습니다.')
      await onChange([...feeds, { ...source, enabled: true }])
      say('네이버 뉴스 검색을 켰습니다.')
    } catch (err) {
      say(`네이버를 연결하지 못했습니다: ${(err as Error).message}`, true)
    } finally {
      setBusy(false)
    }
  }

  const missingPress = DEFAULT_PRESS.filter((p) => !feeds.some((f) => f.url === p.url))
  const addAll = async (list: typeof DEFAULT_PRESS) => {
    await onChange([...feeds, ...list.map((p) => ({ ...p, id: crypto.randomUUID(), enabled: true }))].slice(0, 20))
    say(`소스 ${list.length}곳을 추가했습니다.`)
  }

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const address = url.trim()
    if (feeds.some((f) => f.url === address)) return say('이미 등록한 주소입니다.', true)
    if (feeds.length >= 20) return say('소스는 20개까지 등록할 수 있습니다.', true)
    setBusy(true)
    try {
      // 등록 전에 실제로 읽히는 피드인지 확인한다.
      const { results } = await postApi<{ results: FeedResult[] }>('/api/collect', { feeds: [{ id: 'new', name: name.trim() || '새 소스', url: address }] })
      const r = results[0] as FeedResult & { title?: string }
      if (!r.ok) throw new Error(r.error)
      if (!r.items.length) throw new Error('기사를 읽을 수 없는 피드입니다.')
      const label = (name.trim() || r.title || new URL(address).hostname).slice(0, 80)
      await onChange([...feeds, { id: crypto.randomUUID(), name: label, url: address, enabled: true }])
      setName(''); setUrl('')
      say(`등록했습니다: ${label} (현재 ${r.items.length}건)`)
    } catch (err) {
      say(`등록하지 못했습니다: ${(err as Error).message}`, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="narrow">
      {!import.meta.env.PROD && (
      <div className="card">
        <label className="check">
          <input type="checkbox" checked={!!naver} disabled={busy} onChange={toggleNaver} />
          <b>네이버 뉴스 검색</b>
        </label>
        <p className="muted small">
          관심 키워드(앞의 5개)로 최신순 검색합니다. 서버에 NAVER API HUB 키가 있어야 합니다. 이용약관의 허용 범위(순서 편집, 저장, AI 활용)를 확인한 뒤 사용하세요.
        </p>
      </div>
      )}

      <div className="card row wrap">
        <div className="grow">
          <b>신문사 ({new Set(DEFAULT_PRESS.map((p) => p.name.split(' ')[0])).size}곳)</b>
          <p className="muted small">{[...new Set(DEFAULT_PRESS.map((p) => p.name.split(' ')[0]))].join(' · ')}<br />키워드에 맞는 기사의 제목과 링크를 보여 줍니다. 아래 목록에서 원하는 매체를 끄거나 삭제할 수 있습니다.</p>
        </div>
        <button onClick={() => addAll(missingPress)} disabled={!missingPress.length}>{missingPress.length ? '전체 추가' : '모두 추가됨'}</button>
      </div>
      {!import.meta.env.PROD && (
      <form className="card filters" onSubmit={add}>
        <label>이름<input value={name} onChange={(e) => setName(e.target.value)} placeholder="비우면 피드 제목" maxLength={80} /></label>
        <label className="grow">RSS 주소<input type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" maxLength={500} /></label>
        <button className="primary" disabled={busy}>{busy ? '확인 중…' : '확인 후 등록'}</button>
      </form>
      )}
      <div className="card row wrap">
        <div className="grow">
          <b>자료 추가 문의</b>
          <p className="muted small">현대차그룹, 국세청처럼 다른 기업·기관의 자료가 필요하면 관리자에게 문의하세요. {ADMIN_EMAIL}</p>
        </div>
        <button onClick={async () => {
          const ok = await copyText(`[소스 추가 요청] 받는 사람: ${ADMIN_EMAIL}\n이름:\nRSS 주소(또는 뉴스룸·보도자료 주소):\n쓰려는 이유:`)
          say(ok ? '요청문을 복사했습니다. 빈칸을 채워 보내 주세요.' : '복사에 실패했습니다.', !ok)
        }}>요청문 복사</button>
      </div>
      <div className="card">
        {!rss.length && <div className="empty">연결된 매체가 없습니다. 위에서 추가해 주세요.</div>}
        <ul className="feeds">
          {rss.map((f) => (
            <li key={f.id}>
              <label className="check">
                <input type="checkbox" checked={f.enabled} onChange={() => onChange(feeds.map((x) => (x.id === f.id ? { ...x, enabled: !x.enabled } : x)))} />
                <b>{f.name}</b>
              </label>
              <span className="meta">{f.url}</span>
              <button className="link" onClick={() => onChange(feeds.filter((x) => x.id !== f.id))}>삭제</button>
            </li>
          ))}
        </ul>
      </div>
      <p className="muted small">제목·링크·시각만 보여 주며 기사 본문은 가져오지 않습니다. 각 매체의 이용 조건은 해당 매체의 안내를 따릅니다.</p>
    </div>
  )
}
