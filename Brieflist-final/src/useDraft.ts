// 작성 중인 보고. 화면을 옮기거나 새로고침해도 남도록 이 기기에 임시 저장한다(피드 설명은 저장하지 않는다).
import { useEffect, useState } from 'react'
import type { Article, Collection, Report, SimilarDecision } from './types'
import { scoped } from './lib/scope'

interface Stored {
  picked: Article[]
  round: string
  overview: string
  draftId: string
  base: Report | null
  decisions: Record<string, SimilarDecision> // 기사 URL별 중복 판단
  collections: Collection[] // 이번 보고를 만들며 수집한 범위(대상별 마지막 것)
  org: string
  author: string
}

const saved = (key: string) => {
  try { return localStorage.getItem(scoped(key)) ?? '' } catch { return '' }
}

const fresh = (): Stored => ({
  picked: [], round: '', overview: '', draftId: crypto.randomUUID(), base: null,
  decisions: {}, collections: [], org: saved('brieflist.org'), author: saved('brieflist.author'),
})

export function useDraft(_userId: string) {
  const key = scoped('brieflist.draft.v2')
  const [state, setState] = useState<Stored>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? { ...fresh(), ...(JSON.parse(raw) as Partial<Stored>) } : fresh()
    } catch {
      return fresh()
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ ...state, picked: state.picked.map(({ summary: _drop, ...a }) => a) }))
    } catch {
      // 임시 저장이 막혀도 작성은 계속할 수 있다.
    }
  }, [key, state])

  return {
    ...state,
    setPicked: (f: (p: Article[]) => Article[]) => setState((s) => ({ ...s, picked: f(s.picked) })),
    setRound: (round: string) => setState((s) => ({ ...s, round })),
    setOverview: (overview: string) => setState((s) => ({ ...s, overview })),
    setDecision: (url: string, d: SimilarDecision) => setState((s) => ({ ...s, decisions: { ...s.decisions, [url]: d } })),
    addCollection: (c: Collection) => setState((s) => ({ ...s, collections: [...s.collections.filter((x) => x.kind !== c.kind), c] })),
    setByline: (v: { org?: string; author?: string }) => setState((s) => ({ ...s, ...v })),
    reset: () => setState(fresh()),
    // 원본은 그대로 두고, 복사본을 작업 목록으로 불러와 새 버전으로 확정한다.
    loadReport: (r: Report) =>
      setState({
        picked: r.items.map((i, n) => ({
          id: `${r.id}-${n}`, title: i.title, outlet: i.outlet, url: i.url, publishedAt: i.publishedAt, note: i.note, via: i.via,
        })),
        round: '',
        overview: r.overview ?? '',
        draftId: crypto.randomUUID(),
        base: r,
        decisions: Object.fromEntries(r.items.flatMap((i) => (i.decision ? [[i.url, i.decision]] : []))),
        collections: r.collections ?? [],
        org: r.org ?? '',
        author: r.author ?? '',
      }),
  }
}

export type Draft = ReturnType<typeof useDraft>
