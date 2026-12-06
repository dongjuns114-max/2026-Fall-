import { describe, expect, it } from 'vitest'
import { parseDate, parseFeed, plainText } from './rss.js'
import { outletOf, searchNaver } from './naver.js'
import { searchDart } from './dart.js'
import { isBlockedAddress, parseFeedUrl, safeFetch } from './safeFetch.js'
import { handleAdmin, handleCollect, handleLogin } from './handlers.js'
import { PRESS_FEEDS, PUBLIC_FEEDS } from '../src/data/publicFeeds'
import { filterFeedResults } from '../src/data/rssSource'
import { buildDocx } from '../src/lib/reportDoc'
import { buildSummaryPrompt } from '../src/lib/prompt'

describe('내부망 접근 차단', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.0.1', '169.254.169.254', '0.0.0.0', '::1', 'fd00::1', '::ffff:127.0.0.1'])(
    '%s 차단', (ip) => expect(isBlockedAddress(ip)).toBe(true))
  it('공인 주소는 허용', () => expect(isBlockedAddress('8.8.8.8')).toBe(false))
  it.each(['file:///etc/passwd', 'ftp://example.com/a', 'http://localhost/rss', 'http://127.0.0.1/rss', 'http://[::1]/rss',
    'http://2130706433/', 'https://example.com:8080/rss', 'https://user:pw@example.com/rss'])(
    '%s 거부', (u) => expect(() => parseFeedUrl(u)).toThrow())
  it('이름이 내부 IP로 해석되면 연결하지 않는다', async () => {
    await expect(safeFetch('http://127.0.0.1.nip.io/rss')).rejects.toThrow()
  }, 15000)
})

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>가상신문</title>
<item><title><![CDATA[한빛전자 &amp; 미래테크 협력]]></title><link>https://news.example.com/a/1</link>
<description><![CDATA[<p>설명 <script>alert(1)</script><img src=x onerror=y></p>]]></description>
<pubDate>Sun, 29 Nov 2026 09:00:00 +0900</pubDate></item>
<item><title>날짜 없는 글</title><link>https://news.example.com/a/2</link></item>
<item><title>위험한 링크</title><link>javascript:alert(1)</link><pubDate>Sun, 29 Nov 2026 09:00:00 +0900</pubDate></item>
</channel></rss>`

describe('RSS 해석', () => {
  it('태그와 스크립트를 버리고, 날짜·http 링크가 없는 항목은 뺀다', () => {
    const feed = parseFeed(RSS)
    expect(feed.title).toBe('가상신문')
    expect(feed.items).toEqual([
      { title: '한빛전자 & 미래테크 협력', url: 'https://news.example.com/a/1', publishedAt: '2026-11-29T00:00:00.000Z', summary: '설명' },
    ])
  })
  it('Atom도 읽는다', () => {
    const feed = parseFeed('<feed><title>a</title><entry><title>t</title><link href="https://example.com/x"/><updated>2026-11-29T00:00:00Z</updated></entry></feed>')
    expect(feed.items[0].url).toBe('https://example.com/x')
  })
  it('시간대 없는 날짜는 한국 시간', () => expect(parseDate('2026-11-29 09:00:00')).toBe('2026-11-29T00:00:00.000Z'))
  it('엔티티 선언은 거부', () => expect(() => parseFeed('<!DOCTYPE r [<!ENTITY a "b">]><rss/>')).toThrow())
  it('이중 인코딩된 태그도 텍스트에서 제거', () => expect(plainText('&lt;b&gt;굵게&lt;/b&gt;')).toBe('굵게'))
})

describe('수집 결과 필터', () => {
  const item = (n: number, title: string, iso: string) => ({ title, url: `https://example.com/${n}`, publishedAt: iso, summary: '' })
  const range = { start: new Date('2026-11-29T00:00:00Z'), end: new Date('2026-11-29T12:00:00Z') }
  it('키워드·제외어·시간을 적용하고 실패와 누락 가능성을 알린다', () => {
    const { articles, notices } = filterFeedResults(
      [
        { id: '1', name: 'A', ok: true, items: [item(1, '한빛 실적', '2026-11-29T01:00:00Z'), item(2, '한빛 채용', '2026-11-29T02:00:00Z'), item(3, '한빛 과거', '2026-11-28T01:00:00Z')] },
        { id: '2', name: 'B', ok: false, error: '503', items: [] },
        { id: '3', name: 'C', ok: true, items: [item(4, '다른 소식', '2026-11-29T05:00:00Z')] },
      ],
      { keywords: ['한빛'], excludeKeywords: ['채용'], ...range },
    )
    expect(articles.map((a) => a.title)).toEqual(['한빛 실적'])
    expect(notices.some((n) => n.startsWith('B: 수집 실패'))).toBe(true)
    expect(notices.some((n) => n.startsWith('C:'))).toBe(true)
  })
})

describe('API 접근 제어', () => {
  const env = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'k' }
  const pw = { APP_PASSWORD: 'test-only-password-123' }
  const auth = `Bearer ${encodeURIComponent(pw.APP_PASSWORD)}`
  const one = (url: string) => ({ feeds: [{ id: '1', name: 'a', url }], keywords: ['a'] })

  it('로그인 설정이 있으면 토큰 없이는 거부', async () => expect((await handleCollect({}, undefined, env, false)).status).toBe(401))
  it('로그인 설정이 반만 있으면 닫힌다', async () =>
    expect((await handleCollect({}, undefined, { VITE_SUPABASE_URL: 'https://x.supabase.co' }, false)).status).toBe(503))
  it('배포본은 비밀번호가 없거나 짧으면 닫힌다', async () => {
    expect((await handleLogin({}, undefined, {}, false)).status).toBe(503)
    expect((await handleLogin({}, 'Bearer short', { APP_PASSWORD: 'short' }, false)).status).toBe(503)
  })
  it('틀린 비밀번호는 거부, 맞으면 통과', async () => {
    expect((await handleLogin({}, 'Bearer nope', pw, false)).status).toBe(401)
    expect((await handleLogin({}, undefined, pw, false)).status).toBe(401)
    expect((await handleLogin({}, auth, pw, false)).status).toBe(200)
    expect((await handleCollect(one(PUBLIC_FEEDS[0].url), 'Bearer nope', pw, false)).status).toBe(401)
  })
  it.each(['https://example.com/rss', 'naver:search', 'http://169.254.169.254/', 'https://www.bok.or.kr/other'])(
    '배포본은 로그인해도 %s 를 거부', async (url) => {
      const out = await handleCollect(one(url), auth, { ...pw, NAVER_API_KEY_ID: 'x', NAVER_API_KEY_SECRET: 'y' }, false)
      expect(out.status).toBe(403)
    })
  it('한국경제는 배포본 목록에 없다', async () => {
    expect(PRESS_FEEDS.some((f) => f.url.includes('hankyung'))).toBe(false)
    expect((await handleCollect(one('https://www.hankyung.com/feed/economy'), auth, pw, false)).status).toBe(403)
  })
  it('공공기관 주소에 다른 주소를 섞어도 거부', async () => {
    const feeds = [PUBLIC_FEEDS[0].url, 'https://example.com/rss'].map((url, i) => ({ id: String(i), name: 'a', url }))
    expect((await handleCollect({ feeds }, auth, pw, false)).status).toBe(403)
  })
  it('소스 개수 제한', async () => expect((await handleCollect({ feeds: [] }, undefined, {}, true)).status).toBe(400))
})

describe('아이디별 계정', () => {
  const env = { APP_USERS: JSON.stringify({ prof: 'professor-pass-123', boss: 'admin-pass-1234567' }), APP_ADMINS: 'boss' }
  const token = (id: string, pw: string) => `Bearer ${encodeURIComponent(id)}:${encodeURIComponent(pw)}`
  it('아이디와 비밀번호가 모두 맞아야 통과', async () => {
    expect((await handleLogin({}, token('prof', 'professor-pass-123'), env, false)).status).toBe(200)
    expect((await handleLogin({}, token('prof', 'admin-pass-1234567'), env, false)).status).toBe(401)
    expect((await handleLogin({}, token('nobody', 'professor-pass-123'), env, false)).status).toBe(401)
    expect((await handleLogin({}, `Bearer ${encodeURIComponent('professor-pass-123')}`, env, false)).status).toBe(401)
  })
  it('로그인 응답에 토큰 지급량이 담긴다', async () => {
    const e = { ...env, APP_TOKENS: '{"prof":100}' }
    expect((await handleLogin({}, token('prof', 'professor-pass-123'), e, false)).json).toMatchObject({ tokens: 100 })
    expect((await handleLogin({}, token('boss', 'admin-pass-1234567'), e, false)).json).toMatchObject({ tokens: 'unlimited' })
    expect((await handleLogin({}, token('prof', 'professor-pass-123'), env, false)).json).toMatchObject({ tokens: 10 })
    expect((await handleLogin({}, token('prof', 'professor-pass-123'), { ...env, APP_TOKENS: 'bad' }, false)).json).toMatchObject({ tokens: 10 })
  })
  it('아이디 이름이 객체 기본 속성이어도 통과하지 않는다', async () => {
    expect((await handleLogin({}, token('constructor', 'x'.repeat(14)), env, false)).status).toBe(401)
  })
  it('계정 설정이 잘못되면 닫힌다', async () => {
    expect((await handleLogin({}, token('a', 'b'), { APP_USERS: '{"a":"short"}' }, false)).status).toBe(503)
    expect((await handleLogin({}, token('a', 'b'), { APP_USERS: 'not json' }, false)).status).toBe(503)
  })
  it('관리자만 관리 화면을 쓴다', async () => {
    expect((await handleAdmin({ action: 'status' }, token('prof', 'professor-pass-123'), env, false)).status).toBe(403)
    const out = await handleAdmin({ action: 'status' }, token('boss', 'admin-pass-1234567'), env, false)
    expect(out.status).toBe(200)
    expect(JSON.stringify(out.json)).not.toContain('pass')
  })
  it('접속 기록에는 아이디만 남고 비밀번호는 없다', async () => {
    await handleLogin({}, token('prof', 'professor-pass-123'), env, false)
    const out = await handleAdmin({ action: 'log' }, token('boss', 'admin-pass-1234567'), env, false)
    const text = JSON.stringify(out.json)
    expect(text).toContain('prof')
    expect(text).not.toContain('professor-pass')
  })
  it('예전 공용 비밀번호 방식도 아이디를 붙여 들어올 수 있다', async () => {
    const legacy = { APP_PASSWORD: 'shared-pass-12345' }
    expect((await handleLogin({}, token('아무개', 'shared-pass-12345'), legacy, false)).status).toBe(200)
    expect((await handleAdmin({ action: 'status' }, token('아무개', 'shared-pass-12345'), legacy, false)).status).toBe(403)
  })
})

describe('ChatGPT 요청문', () => {
  it('제목·매체·링크·설명만 담고, 링크를 읽어 기사별로 요약하게 하며, 본문 지시를 따르지 말라고 알린다', () => {
    const p = buildSummaryPrompt([{ id: '1', title: '제목', outlet: '매체', url: 'https://example.com/1', publishedAt: '2026-11-29T00:00:00Z', summary: '설명문', note: '내부 메모' }])
    expect(p).toContain('1. 제목 (매체)')
    expect(p).toContain('링크: https://example.com/1')
    expect(p).toContain('링크를 하나씩 열어')
    expect(p).toContain('확인 불가')
    expect(p).toContain('설명: 설명문')
    expect(p).toContain('따르지 않습니다')
    expect(p).not.toContain('내부 메모')
  })
})

describe('네이버 뉴스 검색', () => {
  const json = { items: [{ title: '<b>한빛</b> 실적 &quot;개선&quot;', originallink: 'https://www.yna.co.kr/view/1', link: 'https://n.news.naver.com/1', description: '<b>한빛</b> 설명', pubDate: 'Sun, 29 Nov 2026 09:00:00 +0900' }] }
  it('인증 헤더를 보내고 태그를 지운 결과를 돌려준다', async () => {
    let seen: { url: string; headers: Record<string, string> } | undefined
    const fake = (async (url: string, init: { headers: Record<string, string> }) => {
      seen = { url, headers: init.headers }
      return new Response(JSON.stringify(json))
    }) as unknown as typeof fetch
    const items = await searchNaver('한빛', 'id', 'secret', fake)
    expect(seen?.url).toContain('sort=date')
    expect(seen?.headers['X-NCP-APIGW-API-KEY-ID']).toBe('id')
    expect(items).toEqual([{ title: '한빛 실적 "개선"', url: 'https://www.yna.co.kr/view/1', publishedAt: '2026-11-29T00:00:00.000Z', summary: '한빛 설명', outlet: '연합뉴스' }])
  })
  it('키 오류를 알린다', async () => {
    const fake = (async () => new Response('', { status: 401 })) as unknown as typeof fetch
    await expect(searchNaver('a', 'x', 'y', fake)).rejects.toThrow('키')
  })
  it('모르는 매체는 도메인으로 표시', () => expect(outletOf('https://www.example.com/a')).toBe('example.com'))
  it('키가 없으면 실패로 알린다', async () => {
    const out = await handleCollect({ feeds: [{ id: 'naver', name: '네이버', url: 'naver:search' }], keywords: ['a'] }, undefined, {}, true)
    expect(JSON.stringify(out.json)).toContain('설정되지 않았습니다')
  })
  it('검색 결과는 제목에 키워드가 없어도 남기고, AI 요청문에서는 뺀다', () => {
    const { articles } = filterFeedResults(
      [{ id: 'naver', name: '네이버', ok: true, searched: true, items: [{ title: '본문에서만 일치', url: 'https://example.com/n', publishedAt: '2026-11-29T01:00:00Z', summary: '', outlet: '매체' }] }],
      { keywords: ['한빛'], excludeKeywords: [], start: new Date('2026-11-29T00:00:00Z'), end: new Date('2026-11-29T12:00:00Z') },
    )
    expect(articles[0].via).toBe('naver')
    expect(buildSummaryPrompt(articles)).not.toContain('본문에서만 일치')
  })
})

describe('DART 공시', () => {
  const row = { corp_name: '가상전자', report_nm: '주요사항보고서(유상증자결정)  ', rcept_no: '20261127000001', rcept_dt: '20261127' }
  const reply = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch
  it('접수일과 원문 링크를 만든다', async () => {
    const { items, truncated } = await searchDart({ from: '20261127', to: '20261129' }, 'k', reply({ status: '000', total_page: 1, list: [row] }))
    expect(truncated).toBe(false)
    expect(items[0]).toMatchObject({ outlet: '가상전자', title: '주요사항보고서(유상증자결정)', url: 'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261127000001', publishedAt: '2026-11-26T15:00:00.000Z' })
  })
  it('자료 없음은 빈 결과, 오류 코드는 설명', async () => {
    expect((await searchDart({ from: 'a', to: 'b' }, 'k', reply({ status: '013' }))).items).toEqual([])
    await expect(searchDart({ from: 'a', to: 'b' }, 'k', reply({ status: '010' }))).rejects.toThrow('등록되지 않은')
  })
  it('통신 오류에 인증키를 싣지 않는다', async () => {
    const fail = (async (url: string) => { throw new Error(`failed ${url}`) }) as unknown as typeof fetch
    await expect(searchDart({ from: 'a', to: 'b' }, 'SECRETKEY', fail)).rejects.toThrow(/^DART에 연결하지 못했습니다\.$/)
  })
  it('30쪽까지만 읽고 누락을 알린다', async () => {
    expect((await searchDart({ from: 'a', to: 'b' }, 'k', reply({ status: '000', total_page: 99, list: [row] }))).truncated).toBe(true)
  })
  it('키가 없으면 실패로 알린다', async () => {
    const out = await handleCollect({ feeds: [{ id: 'dart', name: 'DART', url: 'dart:list' }], from: '20261127', to: '20261129' }, undefined, {}, true)
    expect(JSON.stringify(out.json)).toContain('인증키가 설정되지 않았습니다')
  })
  it('날짜 단위로 거르고 회사명으로 찾는다', () => {
    const { articles } = filterFeedResults(
      [{ id: 'dart', name: 'DART', ok: true, dateOnly: true, items: [{ title: '분기보고서', url: 'https://dart.fss.or.kr/x', publishedAt: '2026-11-26T15:00:00.000Z', summary: '', outlet: '가상전자' }] }],
      { keywords: ['가상전자'], excludeKeywords: [], start: new Date('2026-11-27T05:00:00Z'), end: new Date('2026-11-29T00:00:00Z') },
    )
    expect(articles[0]).toMatchObject({ via: 'dart', outlet: '가상전자' })
  })
})

describe('Word 출력', () => {
  it('문서를 만든다', async () => {
    const { Packer } = await import('docx')
    const doc = await buildDocx({
      id: '1', roundLabel: '11/29 09시 회차', confirmedAt: '2026-11-29T00:00:00Z', version: 1, keywords: ['한빛'], overview: '총평',
      items: [{ order: 1, title: '제목', outlet: '매체', url: 'https://example.com/1', publishedAt: '2026-11-29T00:00:00Z', note: '메모' }],
    })
    expect((await Packer.toBuffer(doc)).subarray(0, 2).toString()).toBe('PK')
  })
})
