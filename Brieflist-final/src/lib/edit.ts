// 정리한 기사를 다듬는 편집 도구. 전부 브라우저 안에서 처리한다.

// 형광펜 표시는 본문에 ==이렇게== 남긴다.
const MARK = /==([^=\n][^\n]*?)==/g

export interface Segment {
  text: string
  mark: boolean
}

export function segments(line: string): Segment[] {
  const out: Segment[] = []
  let last = 0
  for (const m of line.matchAll(MARK)) {
    if (m.index > last) out.push({ text: line.slice(last, m.index), mark: false })
    out.push({ text: m[1], mark: true })
    last = m.index + m[0].length
  }
  if (last < line.length) out.push({ text: line.slice(last), mark: false })
  return out
}

export const stripMarks = (s: string) => s.replace(MARK, '$1')

export interface Edit {
  text: string
  start: number
  end: number
}

// 선택한 부분에 형광펜을 칠하거나 지운다. 여러 줄을 고르면 줄마다 칠한다.
export function toggleHighlight(text: string, start: number, end: number): Edit {
  if (start >= end) return { text, start, end }
  const before = text.slice(0, start)
  const picked = text.slice(start, end)
  const after = text.slice(end)
  if (before.endsWith('==') && after.startsWith('==')) {
    return { text: before.slice(0, -2) + picked + after.slice(2), start: start - 2, end: end - 2 }
  }
  const next = /==/.test(picked)
    ? stripMarks(picked)
    : picked.split('\n').map((l) => l.replace(/^(\s*)(.*?)(\s*)$/, (_m, a: string, core: string, b: string) => (core ? `${a}==${core}==${b}` : l))).join('\n')
  return { text: before + next + after, start, end: start + next.length }
}

// 선택 영역이 걸친 줄을 통째로 지운다.
export function deleteLines(text: string, start: number, end: number): Edit {
  const from = text.lastIndexOf('\n', start - 1) + 1
  const tailAt = text.indexOf('\n', end > start && text[end - 1] === '\n' ? end - 1 : end)
  const to = tailAt < 0 ? text.length : tailAt + 1
  const next = (text.slice(0, from) + text.slice(to)).replace(/\n+$/, '')
  const at = Math.min(from, next.length)
  return { text: next, start: at, end: at }
}

export const tidyBlankLines = (text: string) =>
  text.split('\n').map((l) => l.replace(/[ \t]+$/g, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim()

// 복사할 때 문장 중간에서 끊긴 줄을 잇는다. 문장 끝, 빈 줄, 표시(▲·-·ⓒ)로 시작하는 줄은 그대로 둔다.
export function joinBrokenLines(text: string): string {
  const out: string[] = []
  for (const line of text.split('\n')) {
    const prev = out[out.length - 1]
    const broken = prev && line && !/[.!?…:]["'”’)\]]?$/.test(prev) && !/^[\s▲△■□◆●○▶·\-*ⓒ©\[(<]/.test(line) && prev.length >= 20
    if (broken) out[out.length - 1] = `${prev} ${line.trim()}`
    else out.push(line)
  }
  return out.join('\n')
}

export function replaceAll(text: string, find: string, replace: string): { text: string; count: number } {
  if (!find) return { text, count: 0 }
  const parts = text.split(find)
  return { text: parts.join(replace), count: parts.length - 1 }
}
