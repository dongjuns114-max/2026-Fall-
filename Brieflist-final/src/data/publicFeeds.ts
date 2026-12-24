// 버튼으로 추가하는 피드(2026-11-29에 읽히는 것을 확인). 배포한 서버는 여기 있는 주소만 수집한다(화면과 서버가 함께 쓴다).
// 공공기관 보도자료
export const PUBLIC_FEEDS = [
  { name: '한국은행 보도자료', url: 'https://www.bok.or.kr/portal/bbs/P0000559/news.rss?menuNo=200690' },
  { name: '재정경제부 보도자료', url: 'https://www.moef.go.kr/com/detailRssTagService.do?bbsId=MOSFBBS_000000000028' },
  // 기업이 홍보용으로 직접 내보내는 뉴스룸 피드(2026-12-03 읽히는 것과 날짜·이용 제한 문구 없음을 확인).
  { name: '삼성전자 뉴스룸', url: 'https://news.samsung.com/kr/feed' },
  { name: 'SK하이닉스 뉴스룸', url: 'https://news.skhynix.co.kr/feed' },
]

// 언론사 피드. 이용 허락을 확인한 것이 아니다. 비밀번호가 있는 과제 시연에서 제목·링크·시각만 보여 주기로 사용자가 정했다(2026-11-29).
// 평가가 끝나면 이 목록을 비운다. 자동 수집 제한 조항을 확인한 한국경제는 넣지 않는다.
export const PRESS_FEEDS = [
  { name: '연합뉴스 최신', url: 'https://www.yna.co.kr/rss/news.xml' },
  { name: '동아일보 전체', url: 'https://rss.donga.com/total.xml' },
  { name: '매일경제 경제', url: 'https://www.mk.co.kr/rss/30100041/' },
  { name: '매일경제 기업·경영', url: 'https://www.mk.co.kr/rss/50100032/' },
  // 2026-12-02 추가. 읽히는 것과 robots.txt에서 막지 않은 것만 넣었고, 이용 조건은 확인하지 못했다.
  { name: '머니투데이 최신', url: 'https://rss.mt.co.kr/mt_news.xml' },
  { name: '이데일리 최신', url: 'http://rss.edaily.co.kr/edaily_news.xml' },
  { name: '헤럴드경제 경제', url: 'https://biz.heraldcorp.com/rss/google/economy' },
  { name: '파이낸셜뉴스 최신', url: 'https://www.fnnews.com/rss/r20/fn_realnews_all.xml' },
  { name: '경향신문 경제', url: 'https://www.khan.co.kr/rss/rssdata/economy_news.xml' },
]
// 처음에 자동으로 연결하는 매체. 헤럴드경제는 배포 서버의 요청을 403으로 거절해(2026-12-24 확인) 뺀다.
export const DEFAULT_PRESS = PRESS_FEEDS.filter((f) => !f.url.includes('heraldcorp.com'))
// 한겨레 RSS는 피드에 "재배포, AI 학습 및 활용 금지"가 적혀 있어 넣지 않았다.

// 피드에 "AI 학습 및 활용 금지"가 적힌 매체(2026-12-02 확인). ChatGPT 요약 요청문 복사에서는 뺀다.
export const NO_AI_OUTLETS = ['연합뉴스 최신']
