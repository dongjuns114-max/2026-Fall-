import { useMemo, useState } from 'react'
import type { Report } from '../types'
import type { Say } from '../App'
import { copyText, formatBriefing } from '../lib/briefing'
import { downloadArchiveXlsx } from '../lib/export'
import { refund, spendToken } from '../lib/tokens'
import { coverageLines, downloadDocx } from '../lib/reportDoc'
import { latestByRoot } from '../lib/ranges'
import { ownKeys } from '../lib/scope'
import { headlineOf, summaryOf } from '../lib/headline'
import { DEFAULT_COPY, DEFAULT_EXPORT, formatDate, itemDate, loadFields, saveFields, toggleField, type FieldKey } from '../lib/fields'
import FieldPicker from '../FieldPicker'
import { buildBackup, parseBackup } from '../lib/backup'
import { repo } from '../lib/repo'
import type { Feed } from '../types'

export default function Archive({ reports, feeds, say, onRevise, onPrint, onRestore }: {
  reports: Report[]; feeds: Feed[]; say: Say; onRevise: (r: Report) => void; onPrint: (r: Report) => void
  onRestore: (reports: Report[], feeds: Feed[]) => void
}) {
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [exportFields, setExportFields] = useState(() => loadFields('brieflist.exportFields.v1', DEFAULT_EXPORT))

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...reports]
      .sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
      .filter((r) => !q || [r.roundLabel, formatDate(r.confirmedAt), r.keywords.join(' '), ...r.items.map((i) => i.title)].join(' ').toLowerCase().includes(q))
  }, [reports, query])
  const current = filtered.find((r) => r.id === selectedId) ?? filtered[0]
  const latestIds = useMemo(() => new Set(latestByRoot(reports).map((r) => r.id)), [reports])

  const run = async (task: () => Promise<unknown>, done: string) => {
    const what = done.replace(/ 파일을 내려받았습니다\.$/, ' 내보내기')
    if (!(await spendToken(say, what))) return
    try {
      await task()
      say(done)
    } catch (e) {
      await refund(what)
      say(`내보내기에 실패했습니다. 토큰은 돌려드렸습니다: ${(e as Error).message}`, true)
    }
  }

  const backup = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([buildBackup(reports, feeds)], { type: 'application/json' }))
    a.download = `brieflist-backup-${formatDate(new Date().toISOString()).slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    say('백업 파일을 내려받았습니다.')
  }

  const restore = async (file: File | undefined) => {
    if (!file) return
    try {
      const data = parseBackup(await file.text())
      let all = reports
      for (const r of data.reports) all = await repo.saveReport(r) // 같은 보고는 중복으로 쌓이지 않는다.
      const merged = [...feeds, ...data.feeds.filter((f) => !feeds.some((x) => x.url === f.url))].slice(0, 20)
      onRestore(all, merged)
      say(`백업에서 보고 ${data.reports.length}건을 불러왔습니다.`)
    } catch (e) {
      say((e as Error).message, true)
    }
  }

  const wipe = () => {
    if (!window.confirm('이 계정으로 이 기기에 저장한 보고, 작성 중인 내용, 정리함, 설정을 모두 지울까요? 다른 계정의 데이터는 지워지지 않습니다. 되돌릴 수 없습니다.')) return
    ownKeys().forEach((k) => localStorage.removeItem(k))
    window.location.reload()
  }

  return (
    <>
      <section className="card filters">
        <label className="grow">검색
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="날짜(2026-11-29), 회차, 키워드, 제목" />
        </label>
        <FieldPicker label="엑셀 항목" value={exportFields}
          onToggle={(k: FieldKey) => setExportFields((s) => { const n = toggleField(s, k); saveFields('brieflist.exportFields.v1', n); return n })} />
        <button disabled={!filtered.length}
          onClick={() => run(() => downloadArchiveXlsx(filtered, exportFields), '엑셀 파일을 내려받았습니다.')}>
          {query.trim() ? '검색 결과 엑셀' : '전체 엑셀'}
        </button>
      </section>

      {!current ? (
        <div className="card empty">{reports.length ? '검색 결과가 없습니다.' : '확정한 보고가 아직 없습니다. ‘브리핑 작성’에서 기사를 골라 ‘보고 확정’을 누르면 여기에 쌓입니다.'}</div>
      ) : (
        <div className="split archive">
          <ul className="card replist">
            {filtered.map((r) => (
              <li key={r.id}>
                <button className={r.id === current.id ? 'on' : ''} onClick={() => setSelectedId(r.id)}>
                  <b>{r.roundLabel}</b>
                  <span>{formatDate(r.confirmedAt)} · {r.items.length}건 · v{r.version}{latestIds.has(r.id) ? '' : ' · 이전 버전'}</span>
                </button>
              </li>
            ))}
          </ul>
          <article className="card doc">
            <div className="row wrap">
              <button onClick={() => onPrint(current)}>PDF 저장</button>
              <button onClick={() => run(() => downloadDocx(current), 'Word 파일을 내려받았습니다.')}>Word</button>
              <button onClick={async () => {
                if (!(await spendToken(say, '보고용 복사'))) return
                const ok = await copyText(formatBriefing(current.items, loadFields('brieflist.copyFields.v1', DEFAULT_COPY), headlineOf(current)))
                if (!ok) await refund('보고용 복사')
                say(ok ? '보고용 복사 완료' : '복사에 실패했습니다. 토큰은 돌려드렸습니다.', !ok)
              }}>보고용 복사</button>
              <span className="spacer" />
              <button onClick={() => onRevise(current)}>수정본 만들기</button>
            </div>
            <ReportBody report={current} />
          </article>
        </div>
      )}

      <div className="row wrap datatools">
        <button onClick={backup} disabled={!reports.length}>보고·소스 백업</button>
        <label className="filebutton">백업 불러오기
          <input type="file" accept="application/json,.json" className="sr" onChange={(e) => { restore(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <span className="muted small">기사 정리함 본문은 백업에 포함되지 않습니다.</span>
        <span className="spacer" />
        {repo.mode === 'local' && <button className="link danger" onClick={wipe}>이 기기의 데이터 모두 지우기</button>}
      </div>
    </>
  )
}

export function ReportBody({ report }: { report: Report }) {
  return (
    <div className="report">
      <h2>{headlineOf(report) || report.roundLabel}</h2>
      <p className="meta">{headlineOf(report) && <span>{report.roundLabel}</span>}{report.org && <span>{report.org}</span>}{report.author && <span>작성 {report.author}</span>}<span>확정 {formatDate(report.confirmedAt)}</span><span>v{report.version}</span><span>{report.items.length}건</span>
        {report.keywords.length > 0 && <span>키워드: {report.keywords.join(', ')}</span>}</p>
      {summaryOf(report) && <div className="overview"><h3>총평</h3><p>{summaryOf(report)}</p></div>}
      <ol>
        {report.items.map((i) => (
          <li key={i.order}>
            <b>{i.title}</b>
            <div className="meta"><span>{i.outlet}</span><span>{itemDate(i)}</span></div>
            {i.note && <div>메모: {i.note}</div>}
            <a href={i.url} target="_blank" rel="noreferrer">{i.url}</a>
          </li>
        ))}
      </ol>
      {report.collections && report.collections.length > 0 && (
        <div className="coverage">
          <h3>수집 범위</h3>
          {coverageLines(report).map((line) => <p key={line} className="muted small">{line}</p>)}
        </div>
      )}
    </div>
  )
}
