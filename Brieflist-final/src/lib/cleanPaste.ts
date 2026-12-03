// 붙여넣은 기사 텍스트를 필드로 나눈다. 전부 브라우저 안에서 처리하며 서버로 보내지 않는다.
// 원칙: 못 찾은 정보는 빈칸, 불확실하면 check에 이유를 남기고, 지운 줄은 removed에 남겨 복원할 수 있게 한다.

export type Field = 'title' | 'outlet' | 'reporter' | 'publishedAt' | 'modifiedAt' | 'url'

export interface RemovedLine {
  index: number // 원본에서의 줄 번호(0부터)
  text: string
  reason: string
}

export interface CleanResult {
  fields: Record<Field, string>
  body: string
  removed: RemovedLine[]
  check: Partial<Record<Field, string>> // 확인이 필요한 필드와 이유
  notes: string[]
}

// 출처·기자·저작권 안내는 광고로 취급하지 않고 항상 본문에 남긴다.
const PRESERVE = /ⓒ|©|저작권|무단\s*전재|재배포|copyright|기자|특파원|제보|출처/i

const NOISE: [RegExp, string][] = [
  [/^(광고|AD|Advertisement|sponsored)$/i, '광고'],
  [/^(구독|구독하기|좋아요|공유|공유하기|스크랩|저장|댓글|댓글\s*\d*|응원|후원|프린트|인쇄|URL\s*복사|링크\s*복사)$/, '버튼/메뉴'],
  [/^(글자\s*크기.*|가\s*[+-]?\s*가?|본문\s*(바로가기|글씨).*)$/, '버튼/메뉴'],
  [/^(페이스북|트위터|카카오톡|카카오스토리|네이버\s*블로그|밴드|링크드인|X)(\s*(으로)?\s*공유)?$/, '공유 버튼'],
  [/^(로그인|회원가입|전체\s*메뉴|메뉴|검색|홈|뉴스홈|이전|다음|맨\s*위로|TOP)$/i, '메뉴'],
  [/^(이전\s*기사|다음\s*기사|기사\s*더\s*보기|더\s*보기|목록)$/, '메뉴'],
  [/^(Skip to .*|바로가기)$/i, '메뉴'],
]

// 포털 뉴스(네이버 등) 화면에서 함께 복사되는 버튼·반응·접근성 문구
const PORTAL_NOISE: [RegExp, string][] = [
  [/^[*•·‣◦\-]$/, '빈 목록 기호'],
  [/^(요약|요약봇|요약\s*보기|AI\s*요약|자동\s*요약)(\s*(beta|베타|도움말))?$/i, '요약 버튼'],
  [/^\d*\s*(반응|공감|추천)\s*\d*$/, '반응 수'],
  [/^(좋아요|훈훈해요|슬퍼요|화나요|후속기사\s*원해요|쏠쏠정보|흥미진진|공감백배|분석탁월|후속강추)\s*\d*$/, '반응 버튼'],
  [/^(텍스트\s*음성\s*변환\s*서비스.*|음성으로\s*듣기|본문\s*듣기|듣기)$/, '듣기 기능'],
  [/^(글자\s*크기\s*(변경|설정)하기|SNS\s*보내기|인쇄하기|번역\s*(설정|beta)?|QR\s*코드.*)$/i, '버튼/메뉴'],
  [/^(TALK|구독중|PICK|속보|언론사\s*구독.*|기자\s*구독.*|기자\s*페이지.*|구독\s*후\s*.*)$/i, '구독 버튼'],
  [/^(이\s*기사를?\s*추천합니다|해당\s*언론사(로|에서).*|.*언론사\s*홈(으로)?\s*바로\s*가기)$/, '포털 안내'],
]

const MD_LINK = /\[([^\[\]]*)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\))?[^\s()]*)\)/g

// 줄 단위 처리 전에 링크 표기를 정리한다. 원문 링크는 주소를 남기고, 나머지는 글자만 남긴다.
export const preprocess = (raw: string): string =>
  raw
    .replace(/\r\n?/g, '\n')
    .replace(MD_LINK, (_m, label: string, url: string) => (/^\s*(기사\s*)?원문(\s*보기)?\s*$/.test(label) ? `기사원문: ${url}` : `${label} `))
    .replace(/(기자|특파원)[ \t]*TALK\b/g, '$1')

// 매체 표기가 없을 때 원문 주소의 도메인으로 추정한다.
const OUTLET_DOMAINS: [string, string][] = [
  ['kbs.co.kr', 'KBS'], ['imnews.imbc.com', 'MBC'], ['sbs.co.kr', 'SBS'], ['ytn.co.kr', 'YTN'], ['jtbc.co.kr', 'JTBC'],
  ['yna.co.kr', '연합뉴스'], ['chosun.com', '조선일보'], ['joongang.co.kr', '중앙일보'], ['donga.com', '동아일보'], ['hani.co.kr', '한겨레'],
  ['khan.co.kr', '경향신문'], ['hankyung.com', '한국경제'], ['mk.co.kr', '매일경제'], ['sedaily.com', '서울경제'], ['mt.co.kr', '머니투데이'],
]

const outletFromUrl = (url: string) => {
  try {
    const host = new URL(url).hostname
    return OUTLET_DOMAINS.find(([d]) => host === d || host.endsWith(`.${d}`))?.[1] ?? ''
  } catch {
    return ''
  }
}

const TAIL_HEAD = /^(관련\s*기사|추천\s*기사|많이\s*본\s*(뉴스|기사)?|이\s*기사를?\s*추천|함께\s*볼\s*만한.*|인기\s*(뉴스|기사)|주요\s*뉴스|오늘의\s*(뉴스|핫이슈)|실시간\s*(인기|랭킹).*|댓글\s*\d*\s*(개)?)$/

const DATE = String.raw`\d{4}\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*[일.]?(?:\s*(?:오전|오후)?\s*\d{1,2}\s*:\s*\d{2}(?:\s*:\s*\d{2})?)?`
const LABELED_DATE = new RegExp(
  String.raw`(최초\s*입력|최초\s*등록|기사\s*입력|입력|등록|발행|작성|최종\s*수정|기사\s*수정|수정|업데이트|갱신)\s*[:：]?\s*(${DATE})`,
  'g',
)
const URL_RE = /https?:\/\/[^\s<>"')\]]+/g

export function normalizeDate(raw: string): string {
  const m = raw.match(/(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*[일.]?(?:\s*(오전|오후)?\s*(\d{1,2})\s*:\s*(\d{2}))?/)
  if (!m) return ''
  const [, y, mo, d, ap, hh, mm] = m
  const date = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`
  // 2월 31일처럼 없는 날짜는 추측하지 않는다.
  const real = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)))
  if (real.getUTCMonth() !== Number(mo) - 1 || real.getUTCDate() !== Number(d)) return ''
  if (hh === undefined) return date
  let h = Number(hh)
  if (ap === '오후' && h < 12) h += 12
  if (ap === '오전' && h === 12) h = 0
  if (h > 23 || Number(mm) > 59) return '' // 말이 안 되는 시각은 추측하지 않는다
  return `${date} ${String(h).padStart(2, '0')}:${mm}`
}

const isModified = (label: string) => /수정|업데이트|갱신/.test(label)

type Status = 'body' | 'meta' | 'removed'

export function cleanPaste(raw: string): CleanResult {
  const text = preprocess(raw)
  const lines = text.split('\n').map((l) => l.replace(/[\u00a0\u200b]/g, ' ').trim())
  const status: Status[] = lines.map(() => 'body')
  const reason: string[] = lines.map(() => '')
  const fields: Record<Field, string> = { title: '', outlet: '', reporter: '', publishedAt: '', modifiedAt: '', url: '' }
  const check: Partial<Record<Field, string>> = {}
  const notes: string[] = []
  const meta = (i: number) => { status[i] = 'meta' }

  // 1) 입력/수정 시각: 라벨이 붙은 것만 인정한다(라벨 없는 날짜는 추측하지 않음).
  lines.forEach((line, i) => {
    let left = line
    for (const m of line.matchAll(LABELED_DATE)) {
      const key: Field = isModified(m[1]) ? 'modifiedAt' : 'publishedAt'
      const val = normalizeDate(m[2])
      if (val && !fields[key]) {
        fields[key] = val
        if (!/\d:\d/.test(val)) check[key] = '날짜만 있고 시각이 없습니다'
      }
      left = left.replace(m[0], '')
    }
    if (left !== line && !left.replace(/[|·/,:：\s\-]/g, '')) meta(i)
  })

  // 2) 원문 URL: 라벨이 있거나, 붙여넣기 전체에서 하나뿐일 때만 사용한다.
  const labeled = /(?:(?:기사\s*)?원문(?:\s*링크)?|기사\s*(?:주소|링크|URL)|URL|링크|주소)\s*[:：]?\s*(https?:\/\/[^\s]+)/i
  lines.forEach((line, i) => {
    const m = line.match(labeled)
    if (m && !fields.url) {
      fields.url = m[1]
      if (!line.replace(m[0], '').replace(/[\s|·]/g, '')) meta(i)
    }
  })
  if (!fields.url) {
    const urls = [...new Set(text.match(URL_RE) ?? [])]
    if (urls.length === 1) {
      fields.url = urls[0]
      check.url = '라벨 없이 찾은 링크입니다. 원문 주소가 맞는지 확인하세요'
      lines.forEach((l, i) => { if (l === urls[0]) meta(i) })
    } else if (urls.length > 1) {
      notes.push(`링크가 ${urls.length}개 있어 원문 URL을 고르지 않았습니다. 직접 입력해 주세요.`)
    }
  }

  // 3) 제목 라벨
  lines.forEach((line, i) => {
    const m = line.match(/^제목\s*[:：]\s*(.+)$/)
    if (m && !fields.title) { fields.title = m[1]; meta(i) }
  })

  // 4) 기자: 앞쪽 12줄 → 뒤쪽 12줄 순으로 찾는다. 기자명이 적힌 줄은 본문에도 남긴다(출처 보존).
  const byline = /(?:^|[\s\[(=])([가-힣]{2,4})\s*(?:선임|수습|전문|논설|편집)?\s*(?:기자|특파원|위원)(?![가-힣])/g
  const labeledReporter = /^기자\s*[:：]\s*([가-힣]{2,4})/
  const nonEmpty = lines.map((l, i) => [l, i] as const).filter(([l]) => l)
  const zone = [...nonEmpty.slice(0, 12), ...nonEmpty.slice(-12)]
  const names: string[] = []
  for (const [l, i] of zone) {
    const lab = l.match(labeledReporter)
    if (lab) { names.push(lab[1]); if (!fields.reporter) meta(i); continue }
    for (const m of l.matchAll(byline)) {
      names.push(m[1])
      // 머리말의 "홍길동 기자 abc@x.com"처럼 짧은 줄은 필드로 옮긴다.
      if (i < 12 && status[i] === 'body' && l.replace(m[0], '').replace(/\S+@\S+|[\s|·]/g, '').length === 0) meta(i)
    }
  }
  const uniqueNames = [...new Set(names)]
  if (uniqueNames.length) {
    fields.reporter = uniqueNames[0]
    if (uniqueNames.length > 1) check.reporter = `기자명 후보가 여러 개입니다: ${uniqueNames.join(', ')}`
  }

  // 5) 매체: 라벨 → 지역=매체 머리말 → ⓒ 표기 순. 라벨 외에는 모두 확인 필요로 표시한다.
  for (const [l] of nonEmpty) {
    const m = l.match(/^(?:언론사|매체|제공)\s*[:：]\s*(.+)$/)
    if (m) { fields.outlet = m[1].trim(); break }
  }
  if (!fields.outlet) {
    for (const [l] of nonEmpty.slice(0, 20)) {
      const m = l.match(/[\[(]\s*([^=\])]{1,15}?)\s*=\s*([^\])]{1,20}?)\s*[\])]/)
      if (m) {
        fields.outlet = (/기자/.test(m[2]) ? m[1] : m[2]).trim()
        check.outlet = '기사 머리말에서 추정했습니다'
        break
      }
    }
  }
  if (!fields.outlet) {
    for (const [l] of [...nonEmpty].reverse()) {
      const m = l.match(/[ⓒ©]\s*(?:\d{4}\s*)?([^\s.,][^.,]*?)(?:\s*[.,]|\s+(?:All|무단|저작권)|$)/i)
      const name = m?.[1].replace(/\d{4}/g, '').trim()
      if (name && name.length <= 20) {
        fields.outlet = name
        check.outlet = '저작권 표기에서 추정했습니다'
        break
      }
    }
  }

  if (!fields.outlet && fields.url) {
    fields.outlet = outletFromUrl(fields.url)
    if (fields.outlet) check.outlet = '원문 주소의 도메인에서 추정했습니다'
  }

  // 6) 노이즈 제거. PRESERVE에 걸리는 줄은 절대 지우지 않는다.
  lines.forEach((l, i) => {
    if (status[i] !== 'body' || !l || PRESERVE.test(l)) return
    for (const [re, why] of [...NOISE, ...PORTAL_NOISE]) if (re.test(l)) { status[i] = 'removed'; reason[i] = why; return }
  })
  const bodyIdx = nonEmpty.map(([, i]) => i)
  const tailAt = bodyIdx.findIndex((i, k) => k >= bodyIdx.length * 0.4 && status[i] === 'body' && TAIL_HEAD.test(lines[i]))
  if (tailAt >= 0) {
    for (const i of bodyIdx.slice(tailAt)) {
      if (status[i] === 'body' && !PRESERVE.test(lines[i])) { status[i] = 'removed'; reason[i] = '하단 추천/관련 기사 영역' }
    }
  }

  // 7) 제목: 라벨이 없으면 첫 시각 줄 바로 위의 긴 줄, 없으면 앞쪽의 첫 긴 줄.
  if (!fields.title) {
    const sentence = (l: string) => l.length > 40 && /다\.$/.test(l)
    const ok = (i: number) => status[i] === 'body' && lines[i].length >= 8 && !sentence(lines[i]) && !PRESERVE.test(lines[i])
    const dateLine = new RegExp(LABELED_DATE.source) // g 플래그 없이 쓰기 위한 복사본
    const firstMeta = lines.findIndex((l, i) => status[i] === 'meta' && dateLine.test(l))
    let pick = -1
    if (firstMeta > 0) for (let i = firstMeta - 1; i >= Math.max(0, firstMeta - 6); i--) if (ok(i)) { pick = i; break }
    if (pick < 0) {
      pick = bodyIdx.slice(0, 10).find(ok) ?? -1
      if (pick >= 0) check.title = '시각 줄 근처가 아니라 맨 앞 줄로 추정했습니다'
    }
    if (pick >= 0) {
      fields.title = lines[pick]
      status[pick] = 'meta'
      for (const i of bodyIdx.filter((x) => x < pick)) {
        // 제목 위의 아주 짧은 줄은 섹션 메뉴로 보고 정리 목록에 둔다(복원 가능).
        if (status[i] === 'body' && lines[i].length <= 6 && !PRESERVE.test(lines[i])) { status[i] = 'removed'; reason[i] = '제목 위 짧은 메뉴' }
      }
    } else {
      notes.push('제목으로 볼 만한 줄을 찾지 못했습니다. 직접 입력해 주세요.')
    }
  }
  if (!fields.publishedAt && !fields.modifiedAt) notes.push('입력/수정 시각 라벨을 찾지 못했습니다. 필요하면 직접 입력해 주세요.')

  const body = lines
    .map((l, i) => (status[i] === 'body' ? l : status[i] === 'removed' ? null : undefined))
    .filter((l): l is string => l !== null && l !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const removed = lines
    .map((text, index) => ({ index, text, reason: reason[index] }))
    .filter((r) => status[r.index] === 'removed' && r.text)

  return { fields, body, removed, check, notes }
}

// 정리 결과를 문서에 붙여넣기 좋은 일반 텍스트로 만든다.
export function formatCleaned(f: Record<Field, string>, body: string): string {
  const head = [
    f.title,
    [f.outlet, f.reporter && `${f.reporter} 기자`].filter(Boolean).join(' | '),
    [f.publishedAt && `입력 ${f.publishedAt}`, f.modifiedAt && `수정 ${f.modifiedAt}`].filter(Boolean).join(' | '),
    f.url,
  ].filter(Boolean)
  return `${head.join('\n')}\n\n${body}`.trim()
}

// 복원: 지워진 줄을 본문에 되돌린다. 바로 앞 줄(원본 기준)이 본문에 남아 있으면 그 뒤에, 아니면 맨 끝에 넣는다.
export function restoreLine(body: string, removed: RemovedLine, originalLines: string[]): string {
  const bodyLines = body.split('\n')
  for (let k = removed.index - 1; k >= 0; k--) {
    const prev = originalLines[k]
    if (!prev) continue
    const at = bodyLines.lastIndexOf(prev)
    if (at >= 0) { bodyLines.splice(at + 1, 0, removed.text); return bodyLines.join('\n') }
    break
  }
  return body ? `${body}\n${removed.text}` : removed.text
}
