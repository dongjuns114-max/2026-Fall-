import { XMLParser } from 'fast-xml-parser'

export interface FeedItem {
  title: string
  url: string
  publishedAt: string // ISO 8601
  summary: string // 피드가 제공한 짧은 설명(태그 제거, 최대 300자). 저장하지 않는다.
}

export interface ParsedFeed {
  title: string
  items: FeedItem[]
}

// 국내 매체 피드는 EUC-KR인 경우가 있어 헤더와 XML 선언의 인코딩을 확인한다.
export function decodeFeed(body: Buffer, contentType: string): string {
  const head = body.subarray(0, 200).toString('latin1')
  const declared = /encoding=["']([\w-]+)["']/i.exec(head)?.[1] ?? /charset=([\w-]+)/i.exec(contentType)?.[1] ?? 'utf-8'
  try {
    return new TextDecoder(declared.toLowerCase()).decode(body)
  } catch {
    return new TextDecoder('utf-8').decode(body)
  }
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' }

const decodeEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m
    const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
  })

// 화면에는 항상 텍스트로만 보여 준다.
export const plainText = (s: unknown): string =>
  decodeEntities(decodeEntities(String(s ?? '')).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()

type Node = Record<string, unknown>
const asList = (v: unknown): Node[] => (v === undefined ? [] : Array.isArray(v) ? (v as Node[]) : [v as Node])
const text = (v: unknown): string => (typeof v === 'object' && v !== null ? String((v as Node)['#text'] ?? '') : String(v ?? ''))

function linkOf(item: Node): string {
  const links = Array.isArray(item.link) ? item.link : [item.link]
  for (const l of links as unknown[]) {
    if (typeof l === 'string' && l.trim()) return l.trim()
    if (l && typeof l === 'object') {
      const n = l as Node
      if ((!n['@_rel'] || n['@_rel'] === 'alternate') && n['@_href']) return String(n['@_href'])
    }
  }
  const guid = text(item.guid)
  return /^https?:\/\//.test(guid) ? guid : ''
}

// 시간대가 없는 날짜(예: "2026-11-29 09:10:00")는 한국 시간으로 본다.
export function parseDate(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  const local = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(:\d{2})?)$/.exec(s)
  const d = new Date(local ? `${local[1]}T${local[2]}+09:00` : s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

export function parseFeed(xml: string): ParsedFeed {
  if (/<!ENTITY/i.test(xml)) throw new Error('지원하지 않는 XML 형식입니다.')
  const doc = new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false, trimValues: true }).parse(xml) as Node
  const rss = (doc.rss as Node | undefined)?.channel as Node | undefined
  const atom = doc.feed as Node | undefined
  const rdf = doc['rdf:RDF'] as Node | undefined
  const channel = rss ?? atom ?? (rdf?.channel as Node | undefined)
  if (!channel) throw new Error('RSS 또는 Atom 피드가 아닙니다.')
  const raw = asList(rss ? rss.item : atom ? atom.entry : rdf?.item)

  const items = raw.flatMap((i) => {
    const title = plainText(text(i.title))
    const url = decodeEntities(linkOf(i))
    const publishedAt = parseDate(text(i.pubDate ?? i.published ?? i['dc:date'] ?? i.updated))
    if (!title || !/^https?:\/\//.test(url) || !publishedAt) return []
    const summary = plainText(text(i.description ?? i.summary ?? '')).slice(0, 300)
    return [{ title, url, publishedAt, summary }]
  })
  return { title: plainText(text(channel.title)), items }
}
