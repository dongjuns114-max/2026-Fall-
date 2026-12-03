import type { Article } from '../types'

export interface CollectParams {
  keywords: string[]
  excludeKeywords: string[]
  start: Date
  end: Date
}

export interface CollectResult {
  articles: Article[]
  // API의 결과 수·페이지 제한 때문에 누락됐을 수 있으면 true. 화면에서 경고로 알린다.
  truncated: boolean
  // 데모 데이터 여부. true면 화면에 "데모 데이터"를 항상 표시한다.
  isDemo: boolean
  // 일부 소스 실패·누락 가능성 안내
  notices?: string[]
  failed?: string[] // 실패한 소스
  partial?: string[] // 일부만 가져온 소스
}

// 뉴스 공급자 교체 지점. RSS 구현체는 rssSource.ts. 아래 demoSource는 가상 기사다.
export interface ArticleSource {
  name: string
  collect(params: CollectParams): Promise<CollectResult>
}

// 아래는 모두 직접 지어낸 가상 기사다. 실제 기업·언론사·기사와 무관하다. 예시 도메인 example.com 사용.
const H = 3600_000
function demoArticles(now: Date): Article[] {
  const t = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * H).toISOString()
  const a = (id: string, title: string, outlet: string, h: number, path: string): Article => ({
    id,
    title,
    outlet,
    publishedAt: t(h),
    url: `https://news.example.com/${path}`,
  })
  return [
    a('d1', '한빛전자, 3분기 영업이익 전년 대비 12% 증가', '가상경제신문', 1.2, 'a/1001'),
    // d2는 d1과 같은 기사(추적 파라미터만 다름)
    { ...a('d2', '한빛전자 3분기 영업이익 12% 늘었다', '가상일보', 1.0, 'a/1001'), url: 'https://www.news.example.com/a/1001/?utm_source=kakao&utm_campaign=share' },
    a('d3', '한빛전자, 신규 배터리 공장 부지 확정', '가상산업뉴스', 2.5, 'a/1002'),
    a('d4', '한빛전자 배터리 신공장 부지 확정…내년 착공', '가상투데이', 2.0, 'a/1003'),
    a('d5', '[단독] 한빛전자, 해외 법인 인력 감축 검토', '가상경제신문', 3.1, 'a/1004'),
    a('d6', '한빛전자 경쟁사 미래테크, 신제품 발표회 개최', '가상IT타임스', 4.0, 'a/1005'),
    a('d7', '반도체 업황 개선 신호…업계 "하반기 회복 기대"', '가상산업뉴스', 5.5, 'a/1006'),
    a('d8', '한빛전자 노조, 임금 협상 재개 요구', '가상일보', 7.0, 'a/1007'),
    a('d9', '한빛전자, 협력사 상생 펀드 1천억 규모 조성', '가상투데이', 10.0, 'a/1008'),
    a('d10', '미래테크, 3분기 실적 발표…한빛전자와 격차 줄어', '가상경제신문', 13.5, 'a/1009'),
    a('d11', '한빛전자 ESG 보고서 발간, 탄소 배출 목표 상향', '가상산업뉴스', 15.0, 'a/1010'),
    a('d12', '지역 축제 개막, 주말 방문객 급증', '가상일보', 3.0, 'a/1011'),
  ]
}

export const demoSource: ArticleSource = {
  name: '데모 데이터',
  async collect({ keywords, excludeKeywords, start, end }) {
    await new Promise((r) => setTimeout(r, 300)) // 로딩 상태를 눈으로 확인할 수 있게 하는 지연
    const articles = demoArticles(new Date()).filter((x) => {
      const ts = new Date(x.publishedAt)
      if (ts < start || ts > end) return false
      const hay = x.title
      if (keywords.length && !keywords.some((k) => hay.includes(k))) return false
      return !excludeKeywords.some((k) => hay.includes(k))
    })
    return { articles, truncated: false, isDemo: true }
  },
}
