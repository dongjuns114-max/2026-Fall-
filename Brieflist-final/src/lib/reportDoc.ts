// 확정 보고의 Word(.docx) 출력. PDF는 인쇄 화면(PrintSheet)에서 "PDF로 저장"을 쓴다.
import type { Report } from '../types'
import { formatDate, itemDate } from './fields'
import { headlineOf, summaryOf } from './headline'

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'report'

export const reportTitle = (r: Report) => headlineOf(r) || `뉴스 브리핑 · ${r.roundLabel}`

export const reportMeta = (r: Report) =>
  [headlineOf(r) ? r.roundLabel : '', r.org ?? '', r.author ? `작성 ${r.author}` : '', `확정 ${formatDate(r.confirmedAt)}`, `v${r.version}`, `${r.items.length}건`, r.keywords.length ? `키워드: ${r.keywords.join(', ')}` : '']
    .filter(Boolean)
    .join('  |  ')

const KIND_LABEL = { news: '뉴스', press: '보도자료', filing: '전자공시', watch: '관심 기업' }

// 보고에 남기는 수집 범위. 실패나 일부 누락도 함께 적는다.
export const coverageLines = (r: Report) =>
  (r.collections ?? []).map((c) =>
    [
      `${KIND_LABEL[c.kind]} ${formatDate(c.from)} ~ ${formatDate(c.to)}`,
      `소스: ${c.sources.join(', ')}`,
      c.failed.length ? `수집 실패: ${c.failed.join(', ')}` : '',
      c.partial.length ? `일부만 수집: ${c.partial.join(', ')}` : '',
    ].filter(Boolean).join(' · '),
  )

export async function buildDocx(r: Report) {
  const { Document, ExternalHyperlink, HeadingLevel, Paragraph, TextRun } = await import('docx')
  const children = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, text: reportTitle(r) }),
    new Paragraph({ children: [new TextRun({ text: reportMeta(r), color: '666666', size: 18 })], spacing: { after: 240 } }),
  ]
  if (summaryOf(r)) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, text: '총평' }), new Paragraph({ text: summaryOf(r), spacing: { after: 240 } }))
  }
  children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, text: '주요 기사' }))
  for (const i of r.items) {
    children.push(
      new Paragraph({ children: [new TextRun({ text: `${i.order}. ${i.title}`, bold: true })], spacing: { before: 200 } }),
      new Paragraph({ children: [new TextRun({ text: `${i.outlet} · ${itemDate(i)}`, color: '666666', size: 18 })] }),
    )
    if (i.note) children.push(new Paragraph({ text: `메모: ${i.note}` }))
    children.push(new Paragraph({ children: [new ExternalHyperlink({ link: i.url, children: [new TextRun({ text: i.url, style: 'Hyperlink', size: 18 })] })] }))
  }
  const coverage = coverageLines(r)
  if (coverage.length) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, text: '수집 범위', spacing: { before: 240 } }))
    for (const line of coverage) children.push(new Paragraph({ children: [new TextRun({ text: line, color: '666666', size: 18 })] }))
  }
  return new Document({
    styles: { default: { document: { run: { font: '맑은 고딕', size: 20 } } } },
    sections: [{ children }],
  })
}

export async function downloadDocx(r: Report) {
  const { Packer } = await import('docx')
  const blob = await Packer.toBlob(await buildDocx(r))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `brieflist-${safeName(r.roundLabel)}.docx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
