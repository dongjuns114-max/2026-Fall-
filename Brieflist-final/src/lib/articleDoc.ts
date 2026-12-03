// 정리한 기사(본문 포함)의 복사와 Word 출력. 파일은 브라우저에서 만들어 이 기기에 내려받는다.
import type { Field } from './cleanPaste'
import { segments, stripMarks } from './edit'

export interface CleanedArticle {
  id: string
  fields: Record<Field, string>
  body: string
}

export const metaLines = (f: Record<Field, string>) =>
  [
    [f.outlet, f.reporter && `${f.reporter} 기자`].filter(Boolean).join(' | '),
    [f.publishedAt && `입력 ${f.publishedAt}`, f.modifiedAt && `수정 ${f.modifiedAt}`].filter(Boolean).join(' | '),
  ].filter(Boolean)

export const articlesText = (list: CleanedArticle[]) =>
  list
    .map((a) => `${[a.fields.title, ...metaLines(a.fields), a.fields.url].filter(Boolean).join('\n')}\n\n${stripMarks(a.body)}`.trim())
    .join('\n\n\n')

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// Google Docs·Word에 붙여넣으면 제목과 형광펜이 유지된다. 모든 글자는 이스케이프한다.
export function articlesHtml(list: CleanedArticle[]): string {
  return list
    .map((a) => {
      const meta = metaLines(a.fields).map((l) => `<p style="color:#666">${escapeHtml(l)}</p>`).join('')
      const url = /^https?:\/\//.test(a.fields.url) ? `<p><a href="${escapeHtml(a.fields.url)}">${escapeHtml(a.fields.url)}</a></p>` : ''
      const body = a.body
        .split('\n')
        .map((line) => `<p>${segments(line).map((s) => (s.mark ? `<mark style="background:#fff59d">${escapeHtml(s.text)}</mark>` : escapeHtml(s.text))).join('') || '<br>'}</p>`)
        .join('')
      return `<h2>${escapeHtml(a.fields.title || '(제목 없음)')}</h2>${meta}${url}${body}`
    })
    .join('<hr>')
}

export async function copyArticles(list: CleanedArticle[]): Promise<boolean> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([articlesHtml(list)], { type: 'text/html' }),
        'text/plain': new Blob([articlesText(list)], { type: 'text/plain' }),
      }),
    ])
    return true
  } catch {
    try {
      await navigator.clipboard.writeText(articlesText(list))
      return true
    } catch {
      return false
    }
  }
}

export async function buildArticlesDocx(list: CleanedArticle[]) {
  const { Document, ExternalHyperlink, HeadingLevel, Paragraph, TextRun } = await import('docx')
  const children = list.flatMap((a, n) => [
    new Paragraph({ heading: HeadingLevel.HEADING_1, text: a.fields.title || '(제목 없음)', pageBreakBefore: n > 0 }),
    ...metaLines(a.fields).map((l) => new Paragraph({ children: [new TextRun({ text: l, color: '666666', size: 18 })] })),
    ...(/^https?:\/\//.test(a.fields.url)
      ? [new Paragraph({ children: [new ExternalHyperlink({ link: a.fields.url, children: [new TextRun({ text: a.fields.url, style: 'Hyperlink', size: 18 })] })] })]
      : []),
    new Paragraph({ text: '' }),
    ...a.body.split('\n').map((line) => new Paragraph({ children: segments(line).map((s) => new TextRun({ text: s.text, highlight: s.mark ? 'yellow' : undefined })), spacing: { after: 80 } })),
  ])
  return new Document({ styles: { default: { document: { run: { font: '맑은 고딕', size: 21 } } } }, sections: [{ children }] })
}

export async function downloadArticlesDocx(list: CleanedArticle[]) {
  const { Packer } = await import('docx')
  const blob = await Packer.toBlob(await buildArticlesDocx(list))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${(list[0].fields.title || 'article').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)}${list.length > 1 ? ` 외 ${list.length - 1}건` : ''}.docx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
