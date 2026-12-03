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
  ['내보내기', '보고를 확정하면 PDF, Word, 엑셀, 복사로 내보낼 수 있습니다. 보고 제목은 맨 위에 자동으로 들어갑니다.'],
]

export default function Intro({ onStart }: { onStart: () => void }) {
  return (
    <div className="narrow intro">
      <section className="card">
        <h2>Brieflist</h2>
        <p>뉴스, 보도자료, 공시를 한곳에서 모으고 골라서 보고서로 만듭니다.</p>
        <button className="primary" onClick={onStart}>브리핑 작성하기</button>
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
