import { useMemo, useState } from 'react'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Article, DupMatch, Feed, Report, SimilarDecision } from '../types'
import type { Say } from '../App'
import type { Draft } from '../useDraft'
import { demoSource, type CollectResult } from '../data/source'
import { rssSource } from '../data/rssSource'
import { NO_AI_OUTLETS, PUBLIC_FEEDS } from '../data/publicFeeds'
import { findMatches, normalizeUrl, refsFromReports } from '../lib/dedupe'
import { GROUP_LABEL, IMPORTANT_WORDS, MAX_COMPANIES, addNames, groupOf, importantWord, mentions, type Group } from '../lib/watch'
import { latestClock, nextVersion, pickReports, resolveCollectRange, sinceStart, type ArchiveScope } from '../lib/ranges'
import { copyText, formatBriefing } from '../lib/briefing'
import { DEFAULT_COPY, formatDate, loadFields, saveFields, toggleField, type FieldKey } from '../lib/fields'
import { refund, spendToken } from '../lib/tokens'
import { buildSummaryPrompt } from '../lib/prompt'
import { ADMIN_EMAIL } from '../data/contact'
import { scoped } from '../lib/scope'
import { repo } from '../lib/repo'
import FieldPicker from '../FieldPicker'
import Icon from '../Icon'

const SCOPES: Record<string, { label: string; scope: ArchiveScope }> = {
  last1: { label: '직전 회차', scope: { mode: 'last', rounds: 1 } },
  last2: { label: '최근 2회차', scope: { mode: 'last', rounds: 2 } },
  m1: { label: '최근 1개월', scope: { mode: 'months', months: 1 } },
  m2: { label: '최근 2개월', scope: { mode: 'months', months: 2 } },
}

// 수집 대상. 보도자료와 공시는 정해진 공공 자료라 소스를 등록하지 않아도 된다.
// 관심 기업은 세 가지를 한 번에 조회한다.
type Kind = 'watch' | Group
const KINDS: { key: Kind; label: string }[] = [
  { key: 'news', label: '뉴스' },
  { key: 'press', label: '기관·기업 보도자료' },
  { key: 'filing', label: '전자공시' },
  { key: 'watch', label: '★ 관심 기업' },
]
const PRESS_SOURCES: Feed[] = PUBLIC_FEEDS.map((f, i) => ({ ...f, id: `press${i}`, enabled: true }))
const DART_SOURCE: Feed[] = [{ id: 'dart', name: 'DART 전자공시', url: 'dart:list', enabled: true }]
const DART_TYPES = [['', '전체'], ['A', '정기공시'], ['B', '주요사항보고'], ['C', '발행공시'], ['D', '지분공시'], ['E', '기타공시'], ['F', '외부감사관련'], ['I', '거래소공시'], ['J', '공정위공시']]

// 자주 쓰는 수집 범위는 한 번에 고른다.
const RANGE_CHIPS: Record<'news' | 'long', { label: string; mode: string; hours?: number }[]> = {
  news: [
    { label: '4시간', mode: 'hours', hours: 4 }, { label: '16시간', mode: 'hours', hours: 16 }, { label: '24시간', mode: 'hours', hours: 24 },
    { label: '직전 보고 이후', mode: 'since' }, { label: '09시 이후', mode: 'c9' }, { label: '13시 이후', mode: 'c13' }, { label: '17시 이후', mode: 'c17' },
    { label: '직접 지정', mode: 'custom' },
  ],
  long: [
    { label: '1일', mode: 'hours', hours: 24 }, { label: '3일', mode: 'hours', hours: 72 }, { label: '4일', mode: 'hours', hours: 96 },
    { label: '1주', mode: 'hours', hours: 168 }, { label: '1개월', mode: 'hours', hours: 720 },
    { label: '직전 보고 이후', mode: 'since' }, { label: '직접 지정', mode: 'custom' },
  ],
}
const ACTION: Record<Kind, string> = { news: '뉴스 수집', press: '보도자료 수집', filing: '공시 조회', watch: '관심 기업 조회' }
const PRESS_NAMES = PRESS_SOURCES.map((f) => f.name)

type RangeMode = 'hours' | 'since' | 'c9' | 'c13' | 'c17' | 'custom'
interface KeywordSet { keywords: string; exclude: string }

const loadCompanies = (): string[] => {
  try { return addNames([], (JSON.parse(localStorage.getItem(scoped('brieflist.companies')) ?? '[]') as string[]).join(',')) } catch { return [] }
}

const loadSets = (): KeywordSet[] => {
  try { return JSON.parse(localStorage.getItem(scoped('brieflist.keywordSets')) ?? '[]') as KeywordSet[] } catch { return [] }
}

// 제목에서 관심 키워드를 굵게 표시한다.
function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
}

const DECISIONS: { key: SimilarDecision; label: string }[] = [
  { key: 'exclude', label: '제외' },
  { key: 'representative', label: '대표 기사' },
  { key: 'followup', label: '후속 보도로 포함' },
  { key: 'separate', label: '별개 기사' },
]

const fmt = (iso: string) =>
  !iso ? '시각 미상' : new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })

const toLocalInput = (d: Date) => formatDate(d.toISOString()).replace(' ', 'T')

const splitKeywords = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)

const remember = (key: string, fallback: string) => {
  try { return localStorage.getItem(scoped(key)) ?? fallback } catch { return fallback }
}
const keep = (key: string, value: string) => {
  try { localStorage.setItem(scoped(key), value) } catch { /* 저장이 막혀도 계속 사용 */ }
}

function SortableRow({ a, index, last, onRemove, onMove, onNote }: {
  a: Article; index: number; last: boolean; onRemove: () => void; onMove: (d: -1 | 1) => void; onNote: (v: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: a.id })
  const [editing, setEditing] = useState(false)
  return (
    <li ref={setNodeRef} className={`pick${isDragging ? ' dragging' : ''}`} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <button className="handle" aria-label="드래그해서 순서 변경" {...attributes} {...listeners}>⠿</button>
      <span className="no">{index + 1}</span>
      <div className="pick-body">
        <div className="pick-title"><a href={a.url} target="_blank" rel="noreferrer" title="원문 열기">{a.title}</a></div>
        <div className="meta">{a.outlet} · {a.via === 'dart' ? fmtDay(a.publishedAt) : fmt(a.publishedAt)}</div>
        {editing || a.note ? (
          <input className="note" value={a.note ?? ''} maxLength={300} autoFocus={editing} placeholder="보고에 함께 적을 메모"
            onChange={(e) => onNote(e.target.value)} onBlur={() => setEditing(false)} />
        ) : (
          <button className="link" onClick={() => setEditing(true)}>+ 메모</button>
        )}
      </div>
      <div className="pick-tools">
        <button className="icon" disabled={index === 0} onClick={() => onMove(-1)} aria-label="위로">↑</button>
        <button className="icon" disabled={last} onClick={() => onMove(1)} aria-label="아래로">↓</button>
        <button className="icon" onClick={onRemove} aria-label="빼기">✕</button>
      </div>
    </li>
  )
}

export default function Workspace({ feeds, reports, setReports, draft, say, goSources, goArchive }: {
  feeds: Feed[]; reports: Report[]; setReports: (r: Report[]) => void; draft: Draft; say: Say; goSources: () => void; goArchive: () => void
}) {
  const [kind, setKind] = useState<Kind>('news')
  const [dartType, setDartType] = useState('')
  const newsFeeds = useMemo(() => feeds.filter((f) => f.enabled && !PUBLIC_FEEDS.some((p) => p.url === f.url)), [feeds])
  const active = kind === 'press' ? PRESS_SOURCES : kind === 'filing' ? DART_SOURCE : newsFeeds
  const [companies, setCompanies] = useState(loadCompanies)
  const [companyInput, setCompanyInput] = useState('')
  const [important, setImportant] = useState(() => remember('brieflist.important', ''))
  const [impOnly, setImpOnly] = useState(false)
  const [groupFilter, setGroupFilter] = useState<Group | ''>('')
  const [keywords, setKeywords] = useState(() => remember('brieflist.keywords', '삼성전자, SK하이닉스'))
  const [exclude, setExclude] = useState(() => remember('brieflist.exclude', ''))
  const [rangeMode, setRangeMode] = useState<RangeMode>('hours')
  const [sets, setSets] = useState(loadSets)
  const [moreRanges, setMoreRanges] = useState(false)
  const [confirmed, setConfirmed] = useState('')
  const [cmpFrom, setCmpFrom] = useState(() => toLocalInput(new Date(Date.now() - 30 * 86400_000)).slice(0, 10))
  const [cmpTo, setCmpTo] = useState(() => toLocalInput(new Date()).slice(0, 10))
  const [hoursByKind, setHoursByKind] = useState<Record<Kind, number>>({ news: 24, press: 168, filing: 168, watch: 24 })
  const hours = hoursByKind[kind]
  const setHours = (v: number) => setHoursByKind((h) => ({ ...h, [kind]: v }))
  const [start, setStart] = useState(() => toLocalInput(new Date(Date.now() - 16 * 3600_000)))
  const [end, setEnd] = useState(() => toLocalInput(new Date()))
  const [scopeKey, setScopeKey] = useState('last2')
  // 탭을 옮겨도 각 탭의 수집 결과는 남는다.
  const [results, setResults] = useState<Partial<Record<Kind, CollectResult>>>({})
  const result = results[kind] ?? null
  const setResult = (r: CollectResult | null, k: Kind = kind) => setResults((all) => ({ ...all, [k]: r ?? undefined }))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [dupOnly, setDupOnly] = useState(false)
  const [copyFields, setCopyFields] = useState(() => loadFields('brieflist.copyFields.v1', DEFAULT_COPY))
  const [saving, setSaving] = useState(false)

  const { picked, setPicked, decisions, org, author } = draft
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const saveCompanies = (next: string[]) => {
    setCompanies(next); keep('brieflist.companies', JSON.stringify(next))
  }
  const addCompany = () => {
    const next = addNames(companies, companyInput)
    if (companyInput.trim() && next.length === companies.length) say(`두 글자 이상, 최대 ${MAX_COMPANIES}곳까지 등록할 수 있고 같은 이름은 한 번만 담깁니다.`, true)
    saveCompanies(next); setCompanyInput('')
    return next
  }

  // 뉴스·보도자료·공시를 따로 요청해, 하나가 실패해도 나머지는 보여 준다.
  const collectWatch = async (params: Parameters<typeof demoSource.collect>[0]): Promise<CollectResult> => {
    const groups = [
      { label: '뉴스', list: newsFeeds },
      { label: '보도자료', list: PRESS_SOURCES },
      { label: '공시', list: DART_SOURCE },
    ].filter((g) => g.list.length)
    const settled = await Promise.allSettled(groups.map((g) => rssSource(g.list).collect(params)))
    const notices: string[] = newsFeeds.length ? [] : ['뉴스: 등록한 매체가 없어 보도자료와 공시만 조회했습니다.']
    const found = new Map<string, Article>()
    const failed: string[] = []
    const partial: string[] = []
    let truncated = false
    settled.forEach((s, i) => {
      if (s.status === 'rejected') return failed.push(groups[i].label) && notices.push(`${groups[i].label} 조회 실패: ${(s.reason as Error).message}`)
      s.value.articles.forEach((a) => found.set(a.id, a))
      notices.push(...(s.value.notices ?? []))
      failed.push(...(s.value.failed ?? []))
      partial.push(...(s.value.partial ?? []))
      truncated ||= s.value.truncated
    })
    if (settled.every((s) => s.status === 'rejected')) throw new Error(notices.join(' / '))
    return { articles: [...found.values()], truncated, isDemo: false, notices, failed, partial }
  }

  const collect = async () => {
    const watching = kind === 'watch' ? addCompany() : []
    if (kind === 'watch' && !watching.length) {
      setResult(null); setError('조회할 관심 기업을 먼저 등록해 주세요.'); return
    }
    let range
    try {
      const now = new Date()
      const since = rangeMode === 'since' ? sinceStart(reports, kind) : null
      if (rangeMode === 'since' && !since) throw new Error('이 탭에서 수집해 확정한 보고가 아직 없습니다. 다른 범위를 고르세요.')
      range = resolveCollectRange(
        rangeMode === 'hours' ? { mode: 'hours', hours }
          : rangeMode === 'custom' ? { mode: 'custom', start: new Date(start), end: new Date(end) }
            : { mode: 'custom', start: since ?? latestClock(now, Number(rangeMode.slice(1))), end: now },
        now,
        30, // 경계 누락 방지용 30분 겹침 수집. 겹친 기사는 중복 검사에서 정리된다.
      )
    } catch (e) {
      setResult(null); setError((e as Error).message); return
    }
    keep('brieflist.keywords', keywords); keep('brieflist.exclude', exclude)
    setLoading(true); setError('')
    try {
      const params = { keywords: kind === 'watch' ? watching : splitKeywords(keywords), excludeKeywords: splitKeywords(exclude), ...range }
      const source = active.length ? rssSource(active, dartType) : demoSource
      const collected = kind === 'watch' ? await collectWatch(params) : await source.collect(params)
      setResult(collected, kind)
      if (!collected.isDemo) {
        const sources = kind === 'watch' ? [...newsFeeds, ...PRESS_SOURCES, ...DART_SOURCE] : active
        draft.addCollection({
          kind, from: range.start.toISOString(), to: range.end.toISOString(), keywords: params.keywords,
          sources: sources.map((f) => f.name), failed: collected.failed ?? [], partial: collected.partial ?? [],
        })
      }
      setOpenId(null); setDupOnly(false); setImpOnly(false); setGroupFilter('')
    } catch (e) {
      // 실패를 정상 완료로 보이게 하지 않는다.
      setResult(null); setError(`수집에 실패했습니다: ${(e as Error).message}`)
    } finally {
      setLoading(false)
    }
  }

  const pastReports = useMemo(() => {
    const scope: ArchiveScope = scopeKey === 'custom'
      ? { mode: 'custom', start: new Date(`${cmpFrom}T00:00`), end: new Date(`${cmpTo}T23:59:59`) }
      : SCOPES[scopeKey].scope
    return pickReports(reports, scope, new Date())
  }, [reports, scopeKey, cmpFrom, cmpTo])
  const articles = useMemo(() => result?.articles ?? [], [result])

  // 현재 목록 내 중복은 항상 검사(시간순으로 앞선 기사와 비교), 과거 보고는 선택한 범위와 비교.
  const matches = useMemo(() => {
    const archiveRefs = refsFromReports(pastReports)
    const archiveByUrl = new Map<string, typeof archiveRefs>()
    for (const r of archiveRefs) {
      const key = normalizeUrl(r.url)
      archiveByUrl.set(key, [...(archiveByUrl.get(key) ?? []), r])
    }
    const out: Record<string, DupMatch[]> = {}
    // 같은 묶음의 기사는 서로에게 표시된다(시간 순서와 상관없이 양쪽 모두).
    const current = articles.filter((a) => a.via !== 'dart').map((a) => ({ ...a, source: 'current' as const }))
    for (const a of articles) {
      // 공시는 회사마다 보고서명이 같고 건수도 많아, 제목 유사도 없이 같은 원문만 본다.
      const m = a.via === 'dart'
        ? findMatches(a, archiveByUrl.get(normalizeUrl(a.url)) ?? [])
        : findMatches(a, [...current.filter((x) => x.id !== a.id), ...archiveRefs])
      if (m.length) out[a.id] = m
    }
    return out
  }, [articles, pastReports])

  const flags = useMemo(() => {
    const extra = splitKeywords(important)
    return new Map(articles.flatMap((a) => {
      const word = importantWord(a.title, extra)
      return word ? [[a.id, word] as const] : []
    }))
  }, [articles, important])
  const listed = useMemo(
    () => [...articles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .filter((a) => (!dupOnly || matches[a.id]) && (!impOnly || flags.has(a.id)) && (!groupFilter || groupOf(a, PRESS_NAMES) === groupFilter)),
    [articles, dupOnly, matches, impOnly, flags, groupFilter],
  )
  const marked = kind === 'watch' ? companies : splitKeywords(keywords)
  const action = kind === 'news' && !newsFeeds.length ? '샘플로 체험' : ACTION[kind]
  const dupCount = Object.keys(matches).length
  const pickedUrls = new Set(picked.map((a) => a.url))

  const add = (a: Article) => setPicked((p) => (p.some((x) => x.url === a.url) ? p : [...p, a]))
  const patch = (id: string, v: Partial<Article>) => setPicked((p) => p.map((a) => (a.id === id ? { ...a, ...v } : a)))
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    setPicked((p) => arrayMove(p, p.findIndex((x) => x.id === e.active.id), p.findIndex((x) => x.id === e.over!.id)))
  }

  // 판단에 따라 보고 목록도 함께 맞춘다.
  const decide = (a: Article, d: SimilarDecision) => {
    draft.setDecision(a.url, d)
    if (d === 'exclude') setPicked((p) => p.filter((x) => x.url !== a.url))
    if (d === 'followup') add(a)
    if (d === 'representative') {
      // 이 기사를 담고, 같은 묶음의 다른 기사는 보고에서 뺀다.
      const others = new Set((matches[a.id] ?? []).filter((x) => x.with.source === 'current').map((x) => x.with.url))
      setPicked((p) => [...p.filter((x) => !others.has(x.url) && x.url !== a.url), a])
    }
  }

  const saveSet = () => {
    if (!keywords.trim()) return say('저장할 관심 키워드를 먼저 입력해 주세요.', true)
    const next = [...sets.filter((s) => s.keywords !== keywords.trim()), { keywords: keywords.trim(), exclude: exclude.trim() }].slice(-12)
    setSets(next); keep('brieflist.keywordSets', JSON.stringify(next))
  }
  const removeSet = (k: string) => {
    const next = sets.filter((s) => s.keywords !== k)
    setSets(next); keep('brieflist.keywordSets', JSON.stringify(next))
  }

  const copyBriefing = async () => {
    if (!(await spendToken(say, '보고용 복사'))) return
    const ok = await copyText(formatBriefing(picked, copyFields, draft.overview))
    if (!ok) await refund('보고용 복사')
    say(ok ? `보고용 복사 완료 (${picked.length}건)` : '복사에 실패했습니다. 토큰은 돌려드렸습니다. 브라우저 권한을 확인해 주세요.', !ok)
  }

  // AI를 서버에서 호출하지 않고, 사용자가 쓰는 ChatGPT에 직접 붙여넣을 요청문을 만든다(추가 비용 없음).
  const copyPrompt = async () => {
    const usable = picked.filter((a) => a.via !== 'naver' && !NO_AI_OUTLETS.includes(a.outlet))
    if (!usable.length) return say('네이버 결과와 AI 활용 금지 표시가 있는 매체(연합뉴스)는 요청문에 넣지 않습니다. 보고 제목은 직접 작성해 주세요.', true)
    // 복원한 보고처럼 설명이 없는 기사는 방금 수집한 결과에서 찾아 채운다.
    const descriptions = new Map(articles.map((a) => [a.url, a.summary]))
    const ok = await copyText(buildSummaryPrompt(usable.map((a) => ({ ...a, summary: a.summary ?? descriptions.get(a.url) }))))
    const skipped = picked.length - usable.length
    say(ok ? `요청문을 복사했습니다${skipped ? ` (네이버·AI 활용 금지 표시 매체 ${skipped}건 제외)` : ''}. ChatGPT에 붙여넣으면 링크를 읽고 기사별 요약을 줍니다. 요약은 기사 메모에, 제목은 보고 제목에 옮겨 주세요.` : '복사에 실패했습니다.', !ok)
  }

  const confirm = async () => {
    const now = new Date()
    const label = draft.round.trim() || `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, '0')}시 회차`
    const base = draft.base
    const report: Report = {
      id: draft.draftId,
      roundLabel: base ? `${base.roundLabel.replace(/ \(수정본\)$/, '')} (수정본)` : label,
      confirmedAt: now.toISOString(),
      version: base ? nextVersion(reports, base) : 1,
      baseId: base ? base.baseId ?? base.id : undefined,
      // 여러 탭에서 담았을 수 있으므로 이번 보고에서 수집에 쓴 키워드를 모두 남긴다.
      keywords: draft.collections.length ? [...new Set(draft.collections.flatMap((c) => c.keywords))] : base ? base.keywords : marked,
      collections: draft.collections.length ? draft.collections : undefined,
      overview: draft.overview.trim() || undefined,
      org: org.trim() || undefined,
      author: author.trim() || undefined,
      items: picked.map((a, i) => ({
        order: i + 1, title: a.title, outlet: a.outlet, url: a.url, publishedAt: a.publishedAt,
        note: a.note?.trim() || undefined, via: a.via, decision: decisions[a.url],
      })),
    }
    setSaving(true)
    try {
      setReports(await repo.saveReport(report))
      draft.reset()
      setConfirmed(report.roundLabel)
      say(`보고를 확정했습니다: ${report.roundLabel}`)
    } catch (e) {
      say((e as Error).message, true)
    } finally {
      setSaving(false)
    }
  }

  const toggle = (a: Article) =>
    pickedUrls.has(a.url) ? setPicked((p) => p.filter((x) => x.url !== a.url)) : add(a)

  return (
    <>
      <div className="kinds" role="tablist" aria-label="수집 대상">
        {KINDS.map((k) => (
          <button key={k.key} role="tab" aria-selected={kind === k.key} onClick={() => { setKind(k.key); setError(''); setOpenId(null); setDupOnly(false); setImpOnly(false); setGroupFilter('') }}>
            {k.label}
          </button>
        ))}
      </div>

      <div className="topbar">
        <div className="searchpill">
          <Icon name="search" />
          {kind === 'watch' ? (
            <input value={companyInput} onChange={(e) => setCompanyInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && addCompany()}
              placeholder="관심 기업 이름 입력 후 Enter (쉼표로 여러 곳)" aria-label="관심 기업 추가" />
          ) : (
            <input value={keywords} onChange={(e) => setKeywords(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && collect()}
              placeholder={kind === 'filing' ? '회사명 또는 보고서명 (쉼표로 구분, 비워 두면 전체)' : '키워드 입력 (쉼표로 구분, 비워 두면 전체)'} aria-label="관심 키워드" />
          )}
        </div>
        <button className="primary" onClick={collect} disabled={loading}>{loading ? '가져오는 중…' : action}</button>
      </div>

      {kind === 'watch' ? (
        <div className="sets">
          {companies.map((c) => (
            <span key={c} className="set">
              <span className="setname">{c}{result && <b> {articles.filter((a) => mentions(a, c)).length}</b>}</span>
              <button onClick={() => saveCompanies(companies.filter((x) => x !== c))} aria-label={`${c} 삭제`}>✕</button>
            </span>
          ))}
          {!companies.length && <span className="muted small">관심 기업을 등록하면 뉴스·보도자료·공시를 한 번에 모아 볼 수 있습니다.</span>}
        </div>
      ) : (
      <div className="sets">
        {sets.map((s) => (
          <span key={s.keywords} className="set">
            <button onClick={() => { setKeywords(s.keywords); setExclude(s.exclude) }}>{s.keywords}</button>
            <button onClick={() => removeSet(s.keywords)} aria-label={`${s.keywords} 묶음 삭제`}>✕</button>
          </span>
        ))}
        <button className="link" onClick={saveSet}>+ 이 키워드 저장</button>
      </div>
      )}

      <div className="optionrow" role="group" aria-label="수집 범위">
        <span className="optionlabel">기간</span>
        {RANGE_CHIPS[kind === 'news' ? 'news' : 'long'].map((c, i) => {
          const on = rangeMode === c.mode && (c.mode !== 'hours' || hours === c.hours)
          if (!moreRanges && !on && i >= 3 && c.mode !== 'since') return null
          return (
            <button key={c.label} className={`pill${on ? ' on' : ''}`} aria-pressed={on}
              onClick={() => { setRangeMode(c.mode as RangeMode); if (c.hours) setHours(c.hours) }}>{c.label}</button>
          )
        })}
        <button className="link" aria-expanded={moreRanges} onClick={() => setMoreRanges((v) => !v)}>{moreRanges ? '접기' : '기간 더보기'}</button>
        {moreRanges && rangeMode === 'hours' && (
          <label className="inline"><input type="number" min={1} value={hours} onChange={(e) => setHours(Number(e.target.value))} className="num" aria-label="시간 직접 입력" />시간</label>
        )}
        {rangeMode === 'custom' && (
          <label className="inline"><input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} aria-label="시작" />~
            <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="끝" /></label>
        )}
      </div>

      {kind === 'filing' && (
        <div className="optionrow" role="group" aria-label="공시 유형">
          <span className="optionlabel">유형</span>
          {DART_TYPES.map(([v, label]) => (
            <button key={v} className={`pill${dartType === v ? ' on' : ''}`} aria-pressed={dartType === v} onClick={() => setDartType(v)}>{label}</button>
          ))}
        </div>
      )}

      <details className="advanced">
        <summary>상세 설정 (빼고 싶은 단어 등){exclude.trim() || important.trim() ? ' · 사용 중' : ''}</summary>
      <div className="filterbar">
        <label>제외할 단어
          <input value={exclude} onChange={(e) => setExclude(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && collect()} placeholder="예: 채용, 광고" />
        </label>
        <label title={`기본 단어: ${IMPORTANT_WORDS.join(', ')}`}>중요 단어 추가
          <input value={important} onChange={(e) => { setImportant(e.target.value); keep('brieflist.important', e.target.value) }} placeholder="예: 화재, 파업" />
        </label>
        <label>중복 비교 대상
          <select value={scopeKey} onChange={(e) => setScopeKey(e.target.value)}>
            {Object.entries(SCOPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            <option value="custom">기간 직접 지정</option>
          </select>
        </label>
        {scopeKey === 'custom' && (
          <label><input type="date" value={cmpFrom} onChange={(e) => setCmpFrom(e.target.value)} aria-label="비교 시작일" />~
            <input type="date" value={cmpTo} onChange={(e) => setCmpTo(e.target.value)} aria-label="비교 종료일" /></label>
        )}
        <span className="muted">{pastReports.length ? `과거 보고 ${pastReports.length}회차와 비교` : '비교할 과거 보고 없음'}</span>
      </div>
      </details>

      <div className="split">
        <section className="panel results" aria-label="수집 결과">
          <div className="toolbar">
            <label className="check">
              <input type="checkbox" disabled={!listed.length}
                checked={listed.length > 0 && listed.every((a) => pickedUrls.has(a.url) || decisions[a.url] === 'exclude')}
                onChange={(e) => {
                  const urls = new Set(listed.map((a) => a.url))
                  if (e.target.checked) listed.filter((a) => decisions[a.url] !== 'exclude').forEach(add)
                  else setPicked((p) => p.filter((x) => !urls.has(x.url)))
                }} />
              전체
            </label>
            <button className={`chip${dupOnly ? ' on' : ''}`} aria-pressed={dupOnly} disabled={!dupCount} onClick={() => setDupOnly((v) => !v)}>
              {dupOnly ? '전체 보기' : `중복 의심 ${dupCount}건`}
            </button>
            <button className={`chip${impOnly ? ' on' : ''}`} aria-pressed={impOnly} disabled={!flags.size && !impOnly} onClick={() => setImpOnly((v) => !v)}>
              {impOnly ? '전체 보기' : `중요 ${flags.size}건`}
            </button>
            {result?.isDemo && <span className="tag warn">가상 기사 · 실제 뉴스 아님</span>}
            <span className="spacer" />
            <span className="muted small">{result ? `${listed.length}건` : kind === 'filing' ? '접수일 기준' : ''}</span>
            {kind === 'news' && <button className="link" onClick={goSources}>매체 관리</button>}
          </div>
          {kind === 'watch' && result && (
            <div className="optionrow groups" role="group" aria-label="출처">
              {(['', 'news', 'press', 'filing'] as const).map((g) => (
                <button key={g} className={`pill${groupFilter === g ? ' on' : ''}`} aria-pressed={groupFilter === g} onClick={() => setGroupFilter(g)}>
                  {g ? GROUP_LABEL[g] : '전체'} {g ? articles.filter((a) => groupOf(a, PRESS_NAMES) === g).length : articles.length}
                </button>
              ))}
            </div>
          )}
          {!!result?.notices?.length && (
            <details className="notices">
              <summary>
                {result.failed?.length
                  ? `연결하지 못한 곳 ${result.failed.length}곳 (${result.failed.join(', ')}) · 나머지 결과는 정상입니다`
                  : `수집 안내 ${result.notices.length}건`}
                <span>자세히</span>
              </summary>
              <ul>{result.notices.map((n) => <li key={n}>{n}</li>)}</ul>
            </details>
          )}
          {result?.truncated && <div className="banner warn">결과 제한으로 일부 기사가 누락됐을 수 있습니다.</div>}
          {error && <div className="banner err">{error}</div>}
          {loading && <div className="empty">불러오는 중…</div>}
          {!loading && !result && !error && (
            <div className="empty guide">
              <ol>
                <li><b>1</b>{kind === 'watch' ? '관심 기업과 기간을 정하고' : '키워드와 기간을 정하고'} <button className="primary" onClick={collect}>{action}</button></li>
                <li><b>2</b>중복·중요 표시를 확인하며 보고할 기사를 선택합니다</li>
                <li><b>3</b>순서를 정한 뒤 ‘보고 확정’ 또는 ‘보고용 복사’</li>
              </ol>
            </div>
          )}
          {!loading && result && !listed.length && <div className="empty">조건에 맞는 기사가 없습니다.</div>}
          <ul>
            {!loading && listed.map((a) => {
              const m = matches[a.id] ?? []
              const fromNow = m.filter((x) => x.with.source === 'current')
              const fromArchive = m.filter((x) => x.with.source === 'archive')
              const d = decisions[a.url]
              const added = pickedUrls.has(a.url)
              const open = openId === a.id
              return (
                <li key={a.id} className={`art${d === 'exclude' ? ' off' : ''}${added ? ' added' : ''}`}>
                  <div className="mailrow" onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button,input') && (added || d !== 'exclude')) toggle(a) }}>
                    <input type="checkbox" checked={added} disabled={!added && d === 'exclude'} onChange={() => toggle(a)} aria-label={`보고에 담기: ${a.title}`} />
                    <span className="outlet" title={a.outlet}>{a.outlet}</span>
                    <span className="subject">
                      {[['이번 검색', fromNow], ['아카이브', fromArchive]].map(([label, list]) => {
                        const items = list as DupMatch[]
                        if (!items.length) return null
                        const same = items.some((x) => x.kind === 'same')
                        return (
                          <button key={label as string} className={`tag ${same ? 'same' : 'sim'}`} aria-expanded={open} title={`${label as string}에서 ${items.length}건과 ${same ? '같거나 ' : ''}비슷합니다`}
                            onClick={() => setOpenId(open ? null : a.id)}>{same ? '동일' : '유사'} · {label as string} {items.length}</button>
                        )
                      })}
                      {flags.has(a.id) && <span className="tag imp" title={`제목에 ‘${flags.get(a.id)}’ 포함`}>중요 · {flags.get(a.id)}</span>}
                      {kind === 'watch' && <span className="tag">{GROUP_LABEL[groupOf(a, PRESS_NAMES)]}</span>}
                      {d && <span className="tag">{DECISIONS.find((x) => x.key === d)?.label}</span>}
                      <a href={a.url} target="_blank" rel="noreferrer" title={`원문 열기: ${a.title}`}><Highlight text={a.title} words={marked} /> <span className="ext" aria-hidden="true">↗</span></a>
                      {a.summary && <span className="snippet"> — {a.summary}</span>}
                    </span>
                    <time>{a.via === 'dart' ? fmtDay(a.publishedAt) : fmt(a.publishedAt)}</time>
                  </div>
                  {open && (
                    <div className="compare">
                      {m.map((x, i) => (
                        <div key={i} className="cmp-row">
                          <span className={`tag ${x.kind === 'same' ? 'same' : 'sim'}`}>{x.kind === 'same' ? '동일' : `유사 ${Math.round(x.score * 100)}%`}</span>
                          <div>
                            <a href={x.with.url} target="_blank" rel="noreferrer">{x.with.title}</a>
                            <div className="meta">
                              <span>{x.with.outlet}</span>
                              <span>{x.with.source === 'archive' ? `아카이브: ${x.with.roundLabel} ${x.with.order}번째 기사` : '이번 검색 결과'}</span>
                              <span>{fmt(x.with.publishedAt)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                      <p className="muted small">제목만으로는 같은 사건인지 알 수 없습니다. 원문을 확인하세요.</p>
                      <div className="segment" role="group" aria-label="판단">
                        {DECISIONS.map((x) => (
                          <button key={x.key} className={d === x.key ? 'on' : ''} aria-pressed={d === x.key}
                            onClick={() => decide(a, x.key)}>{x.label}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="footnote">
            {kind === 'press' && `한국은행·재정경제부 등 공공기관과 삼성전자·SK하이닉스 뉴스룸이 발표한 보도자료입니다. 현대차그룹·국세청처럼 다른 곳의 자료가 필요하면 관리자에게 문의하세요. ${ADMIN_EMAIL} `}
            ‘중요’ 표시는 제목에 정해진 단어가 있을 때 붙으며, 내용을 판단한 것은 아닙니다.
          </p>
        </section>

        <section className="panel builder" id="builder" aria-label="보고 구성">
          <div className="cardhead">
            <h2>보고 구성 {picked.length > 0 && <span className="muted">{picked.length}건</span>}</h2>
            <span className="tag">{draft.base ? '수정본 작성 중' : '새 보고'}</span>
            <span className="spacer" />
            {(picked.length > 0 || draft.base) && <button className="link" onClick={draft.reset}>비우기</button>}
          </div>
          <input maxLength={100} value={draft.overview} onChange={(e) => draft.setOverview(e.target.value)}
            placeholder="보고 제목 (선택)" aria-label="보고 제목" />
          <details className="advanced">
            <summary>회차 이름·회사·작성자 (선택)</summary>
            <div className="stack">
          <input value={draft.base ? draft.base.roundLabel : draft.round} disabled={!!draft.base}
            onChange={(e) => draft.setRound(e.target.value)} placeholder="회차 이름 (비워 두면 날짜·시간으로 자동 입력)" aria-label="회차 이름" />
          <div className="byline">
            <input value={org} maxLength={100} onChange={(e) => { draft.setByline({ org: e.target.value }); keep('brieflist.org', e.target.value) }} placeholder="회사·부서 (선택)" aria-label="회사·부서" />
            <input value={author} maxLength={60} onChange={(e) => { draft.setByline({ author: e.target.value }); keep('brieflist.author', e.target.value) }} placeholder="작성자 (선택)" aria-label="작성자" />
          </div>
            </div>
          </details>

          {!picked.length && (confirmed ? (
            <div className="done">
              <b>✓ {confirmed} 저장 완료</b>
              <span>PDF·Word·엑셀은 아카이브에서 내려받습니다.</span>
              <button className="primary" onClick={goArchive}>아카이브에서 내려받기</button>
            </div>
          ) : <div className="empty">왼쪽에서 기사를 체크하면 여기에 담깁니다.</div>)}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={picked.map((a) => a.id)} strategy={verticalListSortingStrategy}>
              <ol>
                {picked.map((a, i) => (
                  <SortableRow key={a.id} a={a} index={i} last={i === picked.length - 1}
                    onRemove={() => setPicked((p) => p.filter((x) => x.id !== a.id))}
                    onMove={(d) => setPicked((p) => arrayMove(p, i, i + d))}
                    onNote={(note) => patch(a.id, { note })} />
                ))}
              </ol>
            </SortableContext>
          </DndContext>

          <div className="builder-foot">
            <button className="primary wide" onClick={confirm} disabled={!picked.length || saving}>{saving ? '저장 중…' : `보고 확정 (${picked.length}건)`}</button>
            <div className="row two">
              <button onClick={copyBriefing} disabled={!picked.length} title="제목·매체·URL을 메신저에 붙여넣기 좋게 복사합니다">보고용 복사</button>
              <button onClick={copyPrompt} disabled={!picked.length} title="기사 링크를 ChatGPT에 읽혀 기사별 핵심 요약을 받는 요청문을 복사합니다. 매체의 AI 활용 조건을 확인하세요">ChatGPT 요약용 복사</button>
            </div>
            <details className="copyopts">
              <summary>복사할 항목 고르기</summary>
              <FieldPicker label="복사 항목" value={copyFields}
                onToggle={(k: FieldKey) => setCopyFields((s) => { const n = toggleField(s, k); saveFields('brieflist.copyFields.v1', n); return n })} />
            </details>
          </div>
        </section>
      </div>
      {picked.length > 0 && (
        <button className="primary jump" onClick={() => document.getElementById('builder')?.scrollIntoView({ behavior: 'smooth' })}>
          {picked.length}건 선택 · 보고 구성 보기
        </button>
      )}
    </>
  )
}
