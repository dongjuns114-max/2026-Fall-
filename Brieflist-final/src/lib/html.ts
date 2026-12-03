// 붙여넣은 HTML을 텍스트로만 바꾼다. 붙여넣기 HTML은 신뢰하지 않는다.
// DOMParser가 만든 문서는 스크립트를 실행하거나 이미지 등 외부 리소스를 불러오지 않는다.
// 결과는 항상 문자열(textContent)이며 innerHTML로 화면에 넣는 곳은 없다.
const DROP = 'script,style,noscript,iframe,object,embed,img,picture,video,audio,source,link,meta,svg,canvas,form,button,input,select,textarea,template,nav,aside'
const BLOCK = new Set(['P', 'DIV', 'BR', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'FIGURE', 'FIGCAPTION', 'BLOCKQUOTE', 'TABLE'])

export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll(DROP).forEach((n) => n.remove())
  doc.querySelectorAll('[hidden],[aria-hidden="true"]').forEach((n) => n.remove())
  let out = ''
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { out += node.textContent ?? ''; return }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as Element
    // '기사원문' 링크는 글자만 남기면 주소를 잃으므로 주소를 함께 적는다.
    const href = el.tagName === 'A' ? el.getAttribute('href') ?? '' : ''
    if (/^https?:\/\//.test(href) && /^\s*(기사\s*)?원문(\s*보기)?\s*$/.test(el.textContent ?? '')) { out += `\n기사원문: ${href}\n`; return }
    const block = BLOCK.has(el.tagName)
    if (block) out += '\n'
    el.childNodes.forEach(walk)
    if (block) out += '\n'
  }
  walk(doc.body)
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}
