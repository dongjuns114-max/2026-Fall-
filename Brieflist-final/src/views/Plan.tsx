// 토큰·요금제. 결제는 연결하지 않았고, 충전 버튼은 모의로만 동작한다.
import type { Say } from '../App'
import { PASS, TOKEN_PACK, buyPass, buyTokens, hasPass, isUnlimited, useWallet } from '../lib/tokens'

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`
const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

export default function Plan({ say }: { say: Say }) {
  const w = useWallet()
  const unlimited = isUnlimited(w)
  const confirmBuy = async (what: string, run: () => Promise<void>) => {
    if (!window.confirm(`${what}\\n\\n실제 결제는 연결되어 있지 않습니다. 확인하면 모의로 충전됩니다.`.replace(/\\n/g, '\n'))) return
    try {
      await run()
      say('모의 충전했습니다. 실제 결제는 이루어지지 않았습니다.')
    } catch (e) {
      say(`충전하지 못했습니다: ${(e as Error).message}`, true)
    }
  }

  return (
    <div className="narrow plan">
      <section className="card">
        <h2>내 토큰</h2>
        <p className="balance">{unlimited ? '무제한' : <>{w.balance}<small>개</small></>}</p>
        <p className="muted small">
          {w.unlimited ? '관리자 계정은 무제한입니다.' : hasPass(w) ? `무제한 패스 사용 중 · ${new Date(w.passUntil as string).toLocaleDateString('ko-KR')}까지` : '내보내기 1회에 토큰 1개가 쓰입니다.'}
        </p>
      </section>

      <section className="card">
        <h2>무엇에 쓰이나요</h2>
        <dl>
          <div><dt>토큰 1개를 쓰는 것</dt><dd>PDF·Word·엑셀로 내보내기, 보고용 복사, 기사 정리 내보내기. 한 번 누를 때마다 1개입니다.</dd></div>
          <div><dt>무료인 것</dt><dd>수집, 필터링, 선택하기, 아카이브 보기, ChatGPT 요약용 복사, 백업</dd></div>
        </dl>
      </section>

      <section className="card">
        <h2>충전</h2>
        <div className="packs">
          <div className="pack">
            <b>토큰 {TOKEN_PACK.tokens}개</b>
            <span className="price">{won(TOKEN_PACK.won)} <i>가설</i></span>
            <button onClick={() => confirmBuy(`토큰 ${TOKEN_PACK.tokens}개를 ${won(TOKEN_PACK.won)}에 충전합니다.`, () => buyTokens())}>모의 충전</button>
          </div>
          <div className="pack">
            <b>무제한 패스 {PASS.days}일</b>
            <span className="price">{won(PASS.won)} <i>가설</i></span>
            <button className="primary" onClick={() => confirmBuy(`무제한 패스 ${PASS.days}일을 ${won(PASS.won)}에 구매합니다.`, () => buyPass())}>모의 구매</button>
          </div>
        </div>
        <p className="muted small">가격은 정해진 것이 아니라 가설입니다. 잔액은 서버가 서명해 확인합니다. 아직 저장소가 없어 이 기기에 서명된 값을 보관하며, 충전은 모의입니다.</p>
      </section>

      <section className="card">
        <h2>최근 내역</h2>
        {w.log.length ? (
          <table className="grid">
            <tbody>
              {w.log.slice(0, 10).map((e, i) => (
                <tr key={i}><td>{when(e.t)}</td><td>{e.what}</td><td>{e.delta === 'pass' ? '패스' : e.delta === 0 ? '무제한' : e.delta > 0 ? `+${e.delta}` : e.delta}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted small">아직 내역이 없습니다.</p>}
      </section>
    </div>
  )
}
