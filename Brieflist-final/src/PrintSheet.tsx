import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// 문서만 담은 인쇄 화면. 브라우저 인쇄 창에서 "PDF로 저장"을 고르면 한글 글꼴 그대로 PDF가 된다.
export default function PrintSheet({ title, brand, onDone, children }: { title: string; brand: string; onDone: () => void; children: ReactNode }) {
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  }, [onDone])
  useEffect(() => {
    const before = document.title
    document.title = title.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80) // PDF 기본 파일 이름
    const finish = () => done.current()
    window.addEventListener('afterprint', finish, { once: true })
    const t = window.setTimeout(() => window.print(), 100)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('afterprint', finish)
      document.title = before
    }
  }, [title])

  return createPortal(<div className="printsheet"><p className="brandline">{brand}</p>{children}</div>, document.body)
}
