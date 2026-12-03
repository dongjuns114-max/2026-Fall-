// 보고 제목. 저장 항목 이름은 예전과 같은 overview 를 쓴다.
// 한 줄(100자 이하)이면 제목으로, 길거나 여러 줄이면 예전 방식의 총평으로 본다.
export const headlineOf = (r: { overview?: string }) => {
  const t = r.overview?.trim() ?? ''
  return t && !t.includes('\n') && t.length <= 100 ? t : ''
}
export const summaryOf = (r: { overview?: string }) => {
  const t = r.overview?.trim() ?? ''
  return t && !headlineOf(r) ? t : ''
}
