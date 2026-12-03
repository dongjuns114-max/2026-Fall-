import { describe, expect, it } from 'vitest'
import { cleanPaste, formatCleaned, normalizeDate, restoreLine } from './cleanPaste'

// 모두 직접 지어낸 가상 기사 형식이다.
const SAMPLE = `홈
정치
경제
한빛전자, 신규 배터리 공장 부지 확정…내년 착공
입력 2026.10.25. 오후 3:12 | 수정 2026.10.25. 오후 4:05
홍길동 기자 gil@example.com
광고
구독
한빛전자는 25일 신규 배터리 공장 부지를 확정했다고 밝혔다.

회사 관계자는 내년 상반기 착공을 목표로 한다고 말했다.
공유하기
관련기사
미래테크, 신제품 발표회 개최
반도체 업황 개선 신호
ⓒ 가상산업뉴스, 무단전재 및 재배포 금지`

describe('날짜 정규화', () => {
  it('오전/오후와 12시 경계', () => {
    expect(normalizeDate('2026.10.25. 오후 3:12')).toBe('2026-10-25 15:12')
    expect(normalizeDate('2026.10.25. 오전 12:05')).toBe('2026-10-25 00:05')
    expect(normalizeDate('2026.10.25. 오후 12:05')).toBe('2026-10-25 12:05')
    expect(normalizeDate('2026-10-25 09:00')).toBe('2026-10-25 09:00')
    expect(normalizeDate('2026년 1월 5일')).toBe('2026-01-05')
  })
  it('말이 안 되는 시각은 빈칸', () => {
    expect(normalizeDate('2026.10.25 25:99')).toBe('')
  })
})

describe('cleanPaste', () => {
  const r = cleanPaste(SAMPLE)
  it('제목·최초 입력·최종 수정을 구분한다', () => {
    expect(r.fields.title).toBe('한빛전자, 신규 배터리 공장 부지 확정…내년 착공')
    expect(r.fields.publishedAt).toBe('2026-10-25 15:12')
    expect(r.fields.modifiedAt).toBe('2026-10-25 16:05')
  })
  it('기자 추출, 매체는 저작권 표기에서 추정하되 확인 필요 표시', () => {
    expect(r.fields.reporter).toBe('홍길동')
    expect(r.fields.outlet).toBe('가상산업뉴스')
    expect(r.check.outlet).toBeTruthy()
  })
  it('링크가 없으면 URL은 빈칸', () => {
    expect(r.fields.url).toBe('')
  })
  it('광고·버튼·메뉴·하단 추천은 지우고 복원 목록에 남긴다', () => {
    const text = r.removed.map((x) => x.text)
    expect(text).toEqual(expect.arrayContaining(['광고', '구독', '공유하기', '관련기사', '홈', '정치', '경제']))
    expect(r.body).not.toContain('미래테크')
  })
  it('저작권 안내와 본문은 남긴다', () => {
    expect(r.body).toContain('ⓒ 가상산업뉴스, 무단전재 및 재배포 금지')
    expect(r.body).toContain('내년 상반기 착공')
  })
  it('복원하면 본문에 되돌아온다', () => {
    const lines = SAMPLE.split('\n')
    const ad = r.removed.find((x) => x.text === '광고')!
    expect(restoreLine(r.body, ad, lines)).toContain('광고')
  })
})

describe('추측하지 않는 경우', () => {
  it('라벨 없는 날짜와 정체불명 텍스트는 빈칸', () => {
    const r = cleanPaste('짧음\n2026.10.25 15:12\n본문 내용입니다')
    expect(r.fields.publishedAt).toBe('')
    expect(r.fields.modifiedAt).toBe('')
    expect(r.fields.reporter).toBe('')
    expect(r.fields.outlet).toBe('')
  })
  it('링크가 여러 개면 고르지 않고, 하나뿐이면 확인 필요로 채운다', () => {
    expect(cleanPaste('제목: 가나다라마바사아\nhttps://a.example.com/1\nhttps://b.example.com/2').fields.url).toBe('')
    const one = cleanPaste('제목: 가나다라마바사아\nhttps://a.example.com/1')
    expect(one.fields.url).toBe('https://a.example.com/1')
    expect(one.check.url).toBeTruthy()
  })
  it('기자회견 같은 단어를 기자명으로 보지 않는다', () => {
    expect(cleanPaste('제목: 가나다라마바사아\n김철수 기자회견이 열렸다').fields.reporter).toBe('')
  })
  it('최종 수정만 있고 입력이 없으면 입력 시각은 빈칸', () => {
    const r = cleanPaste('제목: 가나다라마바사아\n최종수정 2026.10.25. 오후 4:05')
    expect(r.fields.publishedAt).toBe('')
    expect(r.fields.modifiedAt).toBe('2026-10-25 16:05')
  })
  it('출력 형식', () => {
    const out = formatCleaned({ title: 'T', outlet: 'M', reporter: '홍길동', publishedAt: '2026-10-25 15:12', modifiedAt: '', url: 'https://x/1' }, '본문')
    expect(out).toBe('T\nM | 홍길동 기자\n입력 2026-10-25 15:12\nhttps://x/1\n\n본문')
  })
})

// 포털 뉴스에서 복사한 구조를 본뜬 가상 기사
describe('포털 뉴스 복사 형식', () => {
  const pasted = [
    '내일 가상협의회 정기회의…공동 입장 낼까',
    '[홍길동 기자](https://media.example.com/journalist/1)[TALK](https://media.example.com/journalist/talk/1)',
    '입력2026.11.29. 오전 9:57',
    '수정2026.11.29. 오전 10:00',
    '[기사원문](https://news.kbs.co.kr/news/view.do?ncd=1&ref=A)',
    '3반응',
    '[49반응](https://n.news.example.com/comment/1)',
    '요약', '', '* ', '* ', '',
    '텍스트 음성 변환 서비스 사용하기',
    '[글자 크기 변경하기](https://n.news.example.com/a#)',
    '[SNS 보내기](https://n.news.example.com/a#)',
    '[인쇄하기](https://n.news.example.com/a#)',
    '',
    '가상협의회가 내일 오전 10시 연수원에서 올해 하반기 정기회의를 개최합니다.',
    '내일 회의에서는 요약 보고와 함께 4건의 안건이 다뤄질 전망입니다.',
    '',
    '[사진 출처 : 연합뉴스]',
  ].join('\n')
  const r = cleanPaste(pasted)

  it('필드를 나눈다', () => {
    expect(r.fields.title).toBe('내일 가상협의회 정기회의…공동 입장 낼까')
    expect(r.fields.reporter).toBe('홍길동')
    expect(r.fields.publishedAt).toBe('2026-11-29 09:57')
    expect(r.fields.modifiedAt).toBe('2026-11-29 10:00')
    expect(r.fields.url).toBe('https://news.kbs.co.kr/news/view.do?ncd=1&ref=A')
    expect(r.fields.outlet).toBe('KBS')
    expect(r.check.outlet).toBeDefined()
  })
  it('버튼·반응·요약 표시를 걸러 내고 본문과 출처는 남긴다', () => {
    for (const junk of ['반응', 'TALK', '텍스트 음성', '글자 크기', 'SNS', '인쇄하기', 'https://']) expect(r.body).not.toContain(junk)
    expect(r.body.split('\n')).not.toContain('요약')
    expect(r.body.split('\n')).not.toContain('*')
    expect(r.body).toContain('정기회의를 개최합니다.')
    expect(r.body).toContain('요약 보고와 함께') // 문장 속 단어는 지우지 않는다
    expect(r.body).toContain('[사진 출처 : 연합뉴스]')
  })
})
