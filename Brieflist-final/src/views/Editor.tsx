// 붙여넣기 기사 정리·편집 도구. 본문은 서버나 외부로 보내지 않는다.
import { useEffect, useRef, useState } from 'react'
import type { Say } from '../App'
import { cleanPaste, preprocess, restoreLine, type CleanResult, type Field, type RemovedLine } from '../lib/cleanPaste'
import { htmlToText } from '../lib/html'
import { refund, spendToken } from '../lib/tokens'
import { deleteLines, joinBrokenLines, replaceAll, segments, stripMarks, tidyBlankLines, toggleHighlight, type Edit } from '../lib/edit'
import { articlesText, copyArticles, downloadArticlesDocx, metaLines, type CleanedArticle } from '../lib/articleDoc'

const LABELS: Record<Field, string> = {
  title: '제목', outlet: '매체', reporter: '기자', publishedAt: '최초 발행', modifiedAt: '최종 수정', url: '원문 URL',
}
const ORDER: Field[] = ['title', 'outlet', 'reporter', 'publishedAt', 'modifiedAt', 'url']
const EMPTY: Record<Field, string> = { title: '', outlet: '', reporter: '', publishedAt: '', modifiedAt: '', url: '' }
import { scoped } from '../lib/scope'

const SHELF_KEY = 'brieflist.shelf.v1'

const loadShelf = (): CleanedArticle[] => {
  try { return JSON.parse(localStorage.getItem(scoped(SHELF_KEY)) ?? '[]') as CleanedArticle[] } catch { return [] }
}

export function ArticlePages({ list }: { list: CleanedArticle[] }) {
  return (
    <>
      {list.map((a) => (
        <article key={a.id} className="report printarticle">
          <h2>{a.fields.title || '(제목 없음)'}</h2>
          {metaLines(a.fields).map((l) => <p key={l} className="meta">{l}</p>)}
          {a.fields.url && <p className="meta">{a.fields.url}</p>}
          <Marked body={a.body} />
        </article>
      ))}
    </>
  )
}

function Marked({ body }: { body: string }) {
  return (
    <div className="marked">
      {body.split('\n').map((line, i) => (
        <p key={i}>{line ? segments(line).map((s, k) => (s.mark ? <mark key={k}>{s.text}</mark> : s.text)) : <br />}</p>
      ))}
    </div>
  )
}

export default function Editor({ say, onPrint, onAddToBrief }: {
  say: Say; onPrint: (list: CleanedArticle[]) => void; onAddToBrief: (a: CleanedArticle) => void
}) {
  const [raw, setRaw] = useState('')
  const [fields, setFields] = useState<Record<Field, string>>(EMPTY)
  const [check, setCheck] = useState<CleanResult['check']>({})
  const [notes, setNotes] = useState<string[]>([])
  const [removed, setRemoved] = useState<RemovedLine[]>([])
  const [history, setHistory] = useState<{ list: string[]; at: number }>({ list: [''], at: 0 })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [showOrig, setShowOrig] = useState(false)
  const [find, setFind] = useState('')
  const [to, setTo] = useState('')
  // 정리함은 기본적으로 화면에만 남는다. 사용자가 켠 경우에만 이 기기에 저장한다.
  const [keepOnDevice, setKeepOnDevice] = useState(() => loadShelf().length > 0)
  const [shelf, setShelf] = useState<CleanedArticle[]>(loadShelf)
  const area = useRef<HTMLTextAreaElement>(null)
  const body = history.list[history.at]
  const active = !!(body || fields.title || raw)

  useEffect(() => {
    try {
      if (keepOnDevice) localStorage.setItem(scoped(SHELF_KEY), JSON.stringify(shelf))
      else localStorage.removeItem(scoped(SHELF_KEY))
    } catch {
      say('이 기기에 저장하지 못했습니다. 저장 공간을 확인해 주세요.', true)
    }
  }, [keepOnDevice, shelf, say])

  // 되돌리기 기록은 100단계까지. 연속 입력은 한 단계로 묶는다.
  const typing = useRef(0)
  const setBody = (next: string, merge = false) => {
    setHistory((h) => {
      if (next === h.list[h.at]) return h
      const join = merge && Date.now() - typing.current < 700 && h.at > 0 && h.at === h.list.length - 1
      if (merge) typing.current = Date.now()
      const list = [...h.list.slice(0, join ? h.at : h.at + 1), next].slice(-100)
      return { list, at: list.length - 1 }
    })
  }
  const resetBody = (text: string) => { setHistory({ list: [text], at: 0 }); typing.current = 0 }

  const run = (text: string) => {
    const r = cleanPaste(text)
    setFields(r.fields); setCheck(r.check); setNotes(r.notes); setRemoved(r.removed); resetBody(r.body); setPreview(false)
  }

  const clear = () => {
    setRaw(''); setFields(EMPTY); setCheck({}); setNotes([]); setRemoved([]); resetBody(''); setEditingId(null); setShowOrig(false)
  }

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // HTML이 오면 텍스트로만 바꾼다(스크립트·이벤트 핸들러·이미지는 버려진다).
    const html = e.clipboardData.getData('text/html')
    const text = html ? htmlToText(html) : e.clipboardData.getData('text/plain')
    e.preventDefault()
    setRaw(text); setEditingId(null); run(text)
  }

  const apply = (op: (t: string, s: number, e: number) => Edit, needSelection = false) => {
    const el = area.current
    if (!el) return
    if (needSelection && el.selectionStart === el.selectionEnd) return say('본문에서 먼저 글자를 드래그해 선택해 주세요.', true)
    const r = op(body, el.selectionStart, el.selectionEnd)
    setBody(r.text)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.start, r.end) })
  }

  const replace = () => {
    const r = replaceAll(body, find, to)
    setBody(r.text)
    say(r.count ? `${r.count}곳을 바꿨습니다.` : '찾는 글자가 없습니다.', !r.count)
  }

  const current = (): CleanedArticle => ({ id: editingId ?? crypto.randomUUID(), fields, body })

  const keep = () => {
    const a = current()
    setShelf((s) => (s.some((x) => x.id === a.id) ? s.map((x) => (x.id === a.id ? a : x)) : [...s, a]))
    clear()
    say(editingId ? '정리함의 기사를 고쳤습니다.' : '정리함에 담았습니다. 다음 기사를 붙여넣으세요.')
  }

  const open = (a: CleanedArticle) => {
    setEditingId(a.id); setRaw(''); setFields(a.fields); setCheck({}); setNotes([]); setRemoved([]); resetBody(a.body); setPreview(false)
  }

  const move = (i: number, d: -1 | 1) =>
    setShelf((s) => { const n = [...s]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n })

  const copy = async (list: CleanedArticle[]) => {
    if (!(await spendToken(say, '기사 복사'))) return
    const ok = await copyArticles(list)
    if (!ok) await refund('기사 복사')
    say(ok ? '복사했습니다. Google Docs나 Word에 붙여넣으세요.' : '복사에 실패했습니다. 토큰은 돌려드렸습니다. 브라우저 권한을 확인해 주세요.', !ok)
  }
  const word = async (list: CleanedArticle[]) => {
    if (!(await spendToken(say, '기사 Word 내보내기'))) return
    try {
      await downloadArticlesDocx(list)
      say('Word 파일을 내려받았습니다.')
    } catch (e) {
      await refund('기사 Word 내보내기')
      say(`Word 파일을 만들지 못했습니다. 토큰은 돌려드렸습니다: ${(e as Error).message}`, true)
    }
  }

  return (
    <div className="editor">
      <section className="card paste">
        <div className="cardhead">
          <h2>붙여넣기</h2>
          <span className="spacer" />
          {active && <button className="link" onClick={clear}>새로 시작</button>}
        </div>
        <textarea className="raw" rows={6} value={raw} onPaste={onPaste} onChange={(e) => setRaw(e.target.value)}
          placeholder="기사 페이지에서 복사한 내용을 붙여 넣으세요. 광고·메뉴·추천 기사는 자동으로 정리됩니다." aria-label="붙여넣기" />
        <div className="row wrap">
          <button onClick={() => run(raw)} disabled={!raw.trim()}>다시 정리</button>
          {raw && <button onClick={() => setShowOrig((v) => !v)}>{showOrig ? '원본 닫기' : '원본 비교'}</button>}
        </div>
        {showOrig && <textarea className="raw" rows={12} readOnly value={raw} aria-label="붙여넣은 원본" />}
        {notes.map((n) => <div key={n} className="banner warn">{n}</div>)}
        <div className="fields">
          {ORDER.map((k) => (
            <label key={k}>
              <span>{LABELS[k]} {check[k] && <span className="tag warn">확인 필요</span>}</span>
              <input value={fields[k]} placeholder={k.endsWith('At') ? 'YYYY-MM-DD HH:mm' : active && !fields[k] ? '못 찾음 — 직접 입력' : ''}
                onChange={(e) => { setFields((f) => ({ ...f, [k]: e.target.value })); setCheck(({ [k]: _gone, ...rest }) => rest) }} />
              {check[k] && <span className="muted small">{check[k]}</span>}
            </label>
          ))}
        </div>
        {removed.length > 0 && (
          <details>
            <summary>정리된 줄 {removed.length}개 (복원 가능)</summary>
            <ul className="removed">
              {removed.map((r) => (
                <li key={r.index} className="row">
                  <span className="grow">{r.text} <span className="muted small">· {r.reason}</span></span>
                  <button className="link" onClick={() => {
                    setBody(restoreLine(body, r, preprocess(raw).split('\n').map((l) => l.trim())))
                    setRemoved((l) => l.filter((x) => x.index !== r.index))
                  }}>복원</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="card body">
        <div className="tools" role="toolbar" aria-label="편집 도구">
          <button onClick={() => setHistory((h) => ({ ...h, at: Math.max(0, h.at - 1) }))} disabled={!history.at}>되돌리기</button>
          <button onClick={() => setHistory((h) => ({ ...h, at: Math.min(h.list.length - 1, h.at + 1) }))} disabled={history.at >= history.list.length - 1}>다시 실행</button>
          <span className="sep" />
          <button onClick={() => apply(toggleHighlight, true)} disabled={!body || preview}>형광펜</button>
          <button onClick={() => apply(deleteLines)} disabled={!body || preview}>선택 줄 삭제</button>
          <button onClick={() => setBody(joinBrokenLines(body))} disabled={!body || preview}>끊긴 줄 잇기</button>
          <button onClick={() => setBody(tidyBlankLines(body))} disabled={!body || preview}>빈 줄 정리</button>
          <span className="spacer" />
          <button aria-pressed={preview} onClick={() => setPreview((v) => !v)} disabled={!body}>{preview ? '편집으로' : '미리보기'}</button>
        </div>
        <div className="row wrap find">
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="찾기" aria-label="찾기" />
          <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="바꿀 내용" aria-label="바꿀 내용" />
          <button onClick={replace} disabled={!find || !body || preview}>모두 바꾸기</button>
          <span className="spacer" />
          <span className="muted small">{stripMarks(body).replace(/\n/g, '').length.toLocaleString()}자</span>
        </div>
        {preview ? (
          <Marked body={body} />
        ) : (
          <textarea ref={area} className="bodytext" value={body} onChange={(e) => setBody(e.target.value, true)}
            placeholder="정리된 본문이 여기에 나옵니다. 직접 고칠 수 있습니다." aria-label="본문" />
        )}
        <div className="row wrap end">
          <button onClick={() => copy([current()])} disabled={!active}>문서용 복사</button>
          <button onClick={() => word([current()])} disabled={!active}>Word</button>
          <button onClick={() => onPrint([current()])} disabled={!active}>PDF 저장</button>
          <button onClick={() => onAddToBrief(current())} disabled={!fields.title || !fields.url} title={!fields.title || !fields.url ? '제목과 원문 URL이 필요합니다' : undefined}>보고에 담기</button>
          <button className="primary" onClick={keep} disabled={!body && !fields.title}>{editingId ? '고친 내용 저장' : '정리함에 담기'}</button>
        </div>
        <p className="muted small">출처·기자명·저작권 표기는 지우지 않습니다. 기사 이용 권한은 이용자가 확인해야 하며, 정확도는 완전하지 않으니 원본과 대조하세요.</p>
      </section>

      <section className="card shelf">
        <div className="cardhead">
          <h2>정리함 {shelf.length}건</h2>
          <label className="check"><input type="checkbox" checked={keepOnDevice} onChange={(e) => setKeepOnDevice(e.target.checked)} />이 기기에 저장</label>
          <span className="spacer" />
          {shelf.length > 0 && (
            <>
              <button onClick={() => copy(shelf)}>모두 복사</button>
              <button onClick={() => word(shelf)}>Word</button>
              <button onClick={() => onPrint(shelf)}>PDF 저장</button>
              <button className="link" onClick={() => { if (window.confirm('정리함의 기사를 모두 지울까요? 되돌릴 수 없습니다.')) { setShelf([]); setEditingId(null) } }}>모두 지우기</button>
            </>
          )}
        </div>
        {!shelf.length && <p className="muted small">여러 기사를 담아 순서를 정한 뒤 한 문서로 내려받을 수 있습니다. ‘이 기기에 저장’을 끄면 화면을 벗어날 때 사라집니다.</p>}
        <ol>
          {shelf.map((a, i) => (
            <li key={a.id} className="row">
              <span className="no">{i + 1}</span>
              <button className="link grow left" onClick={() => open(a)}>{a.fields.title || articlesText([a]).slice(0, 40) || '(제목 없음)'}</button>
              <span className="muted small">{a.fields.outlet}</span>
              <button className="icon" disabled={i === 0} onClick={() => move(i, -1)} aria-label="위로">↑</button>
              <button className="icon" disabled={i === shelf.length - 1} onClick={() => move(i, 1)} aria-label="아래로">↓</button>
              <button className="icon" onClick={() => setShelf((s) => s.filter((x) => x.id !== a.id))} aria-label="지우기">✕</button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
