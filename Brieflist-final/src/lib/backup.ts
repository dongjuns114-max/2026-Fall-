// 보고와 소스 목록의 백업 파일. 기사 본문은 들어가지 않는다.
import { z } from 'zod'
import type { Feed, Report } from '../types'

// 가져온 파일은 믿지 않는다. 링크는 화면에서 눌리므로 http(s)만 받는다.
export const isWebUrl = (s: string) => /^https?:\/\/[^\s]+$/i.test(s)
const webUrl = z.string().max(2000).refine(isWebUrl)

const Item = z.object({
  order: z.number().int().positive(),
  title: z.string().max(500),
  outlet: z.string().max(100),
  url: webUrl,
  publishedAt: z.string().max(40),
  note: z.string().max(300).optional(),
  via: z.enum(['naver', 'dart']).optional(),
  decision: z.enum(['exclude', 'representative', 'followup', 'separate']).optional(),
})

const Names = z.array(z.string().max(200)).max(100)
const Collection = z.object({
  kind: z.enum(['news', 'press', 'filing', 'watch']),
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  keywords: Names,
  sources: Names,
  failed: Names,
  partial: Names,
})

const ReportSchema = z.object({
  id: z.uuid(),
  roundLabel: z.string().max(200),
  confirmedAt: z.iso.datetime(),
  version: z.number().int().positive(),
  baseId: z.uuid().optional(),
  keywords: z.array(z.string().max(100)).max(100),
  items: z.array(Item).max(500),
  overview: z.string().max(2000).optional(),
  org: z.string().max(100).optional(),
  author: z.string().max(60).optional(),
  collections: z.array(Collection).max(4).optional(),
})

const Backup = z.object({
  app: z.literal('brieflist'),
  reports: z.array(ReportSchema).max(2000),
  feeds: z.array(z.object({ id: z.string().max(80), name: z.string().max(80), url: z.string().max(500), enabled: z.boolean() })).max(20),
})

export const buildBackup = (reports: Report[], feeds: Feed[]) => JSON.stringify({ app: 'brieflist', reports, feeds }, null, 2)

export function parseBackup(text: string): { reports: Report[]; feeds: Feed[] } {
  try {
    const data = Backup.parse(JSON.parse(text))
    return { reports: data.reports, feeds: data.feeds }
  } catch {
    throw new Error('Brieflist 백업 파일이 아니거나 형식이 올바르지 않습니다.')
  }
}
