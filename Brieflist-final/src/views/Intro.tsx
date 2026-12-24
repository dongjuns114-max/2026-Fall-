// 처음 쓰는 사람을 위한 소개 화면.
import { ADMIN_EMAIL } from '../data/contact'

const SOURCES = [
  ['뉴스', '입력한 키워드를 기반으로 신문사가 낸 기사의 제목과 링크를 보여 줍니다. 원하는 매체를 추가하거나 제외할 수 있습니다.'],
  ['기관·기업 보도자료', '한국은행·재정경제부 등 공공기관과 삼성전자·SK하이닉스 뉴스룸이 직접 발표한 보도자료를 모아 봅니다.'],
  ['전자공시', 'DART에 올라온 상장사 공시를 조회해 유상증자, 대표이사 변경, 소송 등 주요 사안을 확인할 수 있습니다.'],
  ['관심 기업', '관심 있는 기업을 등록해 두면 뉴스·보도자료·공시를 한 번에 모아 볼 수 있습니다.'],
]

const STEPS = [
  ['수집', '자료 종류를 고르고 키워드와 기간을 정해 수집합니다.'],
  ['필터링', '중복·유사 기사를 확인하고 제외할 단어를 지정합니다. 유상증자, 소송처럼 눈여겨볼 단어가 제목에 있으면 ‘중요’로 표시됩니다.'],
  ['선택하기', '보고에 넣을 기사를 선택하고 순서와 메모를 정리합니다.'],
  ['내보내기', '보고를 확정하면 PDF, Word, 엑셀, 복사로 내보낼 수 있습니다. 보고 제목은 맨 위에 자동으로 들어갑니다. 내보내기 1회에 토큰 1개가 쓰이며, 조회까지는 무료입니다.'],
]

const DETAILS = [
  ['중복 확인', '‘동일’은 같은 주소의 기사, ‘유사’는 제목이 45% 이상 비슷한 기사입니다. 이번 검색 결과 안에서 겹치는지, 아카이브(지난 보고)와 겹치는지를 따로 보여 주고, 서로 비슷한 기사 양쪽에 표시합니다. 자동으로 지우지 않고 제외·대표 기사·후속 보도로 포함·별개 기사 중에서 직접 고릅니다.'],
  ['중요 표시', '제목에 유상증자, 횡령, 소송, 대표이사 변경 같은 단어가 있으면 ‘중요’가 붙습니다. 띄어쓰기는 무시하며, 상세 필터에서 단어를 더 넣을 수 있습니다. 단어 일치 방식이고 내용을 판단하지는 않습니다.'],
  ['직전 보고 이후', '지난 보고에 담긴 마지막 수집 시각부터 이어서 가져옵니다. 일부 소스가 실패했으면 그 지점부터 다시 봅니다. 수집 범위와 실패한 소스는 보고서 끝에 기록됩니다.'],
  ['관심 기업', '등록한 이름이 제목에 들어간 뉴스·보도자료·공시를 모읍니다. 공시는 회사명으로도 찾습니다. 이름 글자가 들어가면 모두 나오므로 짧은 이름은 다른 회사가 섞일 수 있습니다.'],
  ['보고서', '보고 제목은 문서 맨 위에 자동으로 들어갑니다. 확정하면 아카이브에 저장되고, 수정본은 원본을 남긴 채 새 버전으로 만듭니다. 보고와 설정은 로그인한 계정별로 이 기기에 저장됩니다.'],
  ['토큰과 요금제', '수집·필터링·선택은 무료이고, 내보내기(PDF·Word·엑셀·보고용 복사)할 때마다 토큰 1개가 쓰입니다. 토큰을 충전하거나 무제한 패스를 쓸 수 있고, 결제는 아직 연결하지 않아 충전은 모의로만 됩니다.'],
  ['기사 정리','붙여넣은 기사에서 제목·매체·시각·주소를 나누고 광고·메뉴·추천 기사를 줄 단위로 걸러 냅니다. 걸러 낸 줄은 복원할 수 있고, 처리는 브라우저 안에서만 합니다.'],
]

const BUILD = [
  ['네 가지 자료를 한곳에서', '언론사 RSS, 공공기관·기업 보도자료, 금융감독원 DART 공시(오픈 API), 관심 기업 통합 조회를 하나의 선택 목록으로 합칩니다.'],
  ['중복을 사람이 판단하도록', '주소가 같거나 제목이 비슷한 기사를 이번 검색과 지난 보고 양쪽에서 찾아 표시하고, 제외·대표·후속을 직접 고릅니다.'],
  ['서버에서 지키는 것', '로그인 확인, 정해 둔 소스만 수집, 내부망 주소 접근 차단, 서버가 서명한 토큰 잔액. 저장소(DB)가 없어 토큰 검증에는 한계가 있습니다.'],
  ['끊겨도 멈추지 않게', '매체 연결이 실패하면 다시 시도하고, 실패한 곳은 숨기지 않고 알려 줍니다. 자동 테스트 145개로 확인합니다.'],
  ['지킨 원칙', '기사 본문은 가져오거나 저장하지 않습니다. 실제 결제는 연결하지 않았고 가격은 가설입니다.'],
  ['수익 모델(구상)', '조회는 무료, 내보내기에 토큰을 쓰거나 기간 패스를 사는 방식입니다.'],
]

export default function Intro({ onStart }: { onStart: () => void }) {
  return (
    <div className="narrow intro">
      <section className="card hero">
        <p className="eyebrow">PR·IR 담당자를 위한 브리핑 도구</p>
        <h2>흩어진 뉴스와 공시를<br />아침 보고 한 장으로</h2>
        <p className="lead">뉴스, 보도자료, 공시를 한곳에서 모으고 골라서 보고서로 만듭니다.</p>
        <button className="primary" onClick={onStart}>브리핑 작성하기</button>
        <ol className="flow">
          {STEPS.map(([name], i) => (<li key={name}><b>{i + 1}</b>{name}</li>))}
        </ol>
      </section>

      <section className="card">
        <h2>활용법 영상</h2>
        <figure className="guidevideo">
          <video controls preload="none" poster="/media/howto.jpg" src="/media/howto.mp4" aria-label="30초 사용법: 화면을 따라 클릭해 보세요" />
          <figcaption><b>30초 사용법</b> · 실제 화면에서 수집부터 내려받기까지 따라 눌러 봅니다 (기사는 예시, 소리 없음)</figcaption>
        </figure>
      </section>

      <section className="card">
        <h2>서비스 소개 영상</h2>
        <div className="clips">
          {[
            ['AI 영화', '아침 보고에 쫓기는 하루', 'film'],
            ['모션그래픽', '수집부터 보고까지', 'motion'],
          ].map(([name, caption, file]) => (
            <figure key={file}>
              <video controls preload="none" poster={`/media/${file}.jpg`} src={`/media/${file}.mp4`} aria-label={`${name}: ${caption}`} />
              <figcaption><b>{name}</b> · {caption}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>왜, 어떻게 만들었나</h2>
        <p>사모펀드에서 인턴으로 IR팀 보조 업무를 하면서 <b>불필요한 단순 작업이 반복된다</b>고 느꼈고, 이런 일을 효율화할 필요가 있다고 생각해 만들었습니다.</p>
        <p>PR·IR 담당자의 아침 보고는 여러 사이트를 돌며 기사와 공시를 찾고, 겹치는 것을 걸러 문서로 옮기는 일입니다. 뉴스를 모아 보여 주는 데서 끝나지 않고 <b>보고서가 나올 때까지의 과정 전체</b>를 한 화면에서 하도록 만들었습니다.</p>
        <dl>
          {BUILD.map(([name, text]) => (<div key={name}><dt>{name}</dt><dd>{text}</dd></div>))}
        </dl>
      </section>
      <section className="card">
        <h2>모아 보는 자료</h2>
        <dl>
          {SOURCES.map(([name, text]) => (<div key={name}><dt>{name}</dt><dd>{text}</dd></div>))}
        </dl>
        <p className="muted small">
          현대차그룹, 국세청처럼 다른 기업·기관의 자료가 필요하면 관리자에게 문의하세요. <a href={`mailto:${ADMIN_EMAIL}`}>{ADMIN_EMAIL}</a>
        </p>
      </section>

      <section className="card">
        <h2>사용 순서</h2>
        <ol className="steps">
          {STEPS.map(([name, text]) => (<li key={name}><b>{name}</b><span>{text}</span></li>))}
        </ol>
      </section>

      <section className="card">
        <h2>기능 자세히</h2>
        {DETAILS.map(([name, text]) => (<details className="more" key={name}><summary>{name}</summary><p>{text}</p></details>))}
      </section>

      <section className="card">
        <h2>알아 두세요</h2>
        <ul className="plain">
          <li>기사 본문은 가져오거나 저장하지 않고 제목·링크·시각만 다룹니다.</li>
          <li>‘중요’ 표시는 제목에 정해진 단어가 있는지만 확인합니다.</li>
          <li>중복 표시는 제목이 비슷한지를 기준으로 하므로, 같은 사건인지는 직접 확인해 주세요.</li>
          <li>접속기록(아이디, 로그기록)이 남습니다.</li>
        </ul>
      </section>
    </div>
  )
}
