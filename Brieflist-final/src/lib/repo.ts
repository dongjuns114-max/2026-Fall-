// 저장소. 로그인 설정이 있으면 서버(Supabase), 없으면 이 기기의 브라우저에 저장한다.
import { DEFAULT_PRESS } from '../data/publicFeeds'
import type { Feed, Report } from '../types'
import { StorageError, loadReports, saveReport } from './storage'
import { supabase } from './supabase'
import { scoped } from './scope'

export interface Repo {
  mode: 'server' | 'local'
  loadReports(): Promise<Report[]>
  saveReport(report: Report): Promise<Report[]>
  loadFeeds(): Promise<Feed[]>
  saveFeeds(feeds: Feed[]): Promise<void>
}

const FEEDS_KEY = 'brieflist.feeds.v1'

const localRepo: Repo = {
  mode: 'local',
  loadReports: async () => loadReports(),
  saveReport: async (r) => saveReport(r),
  loadFeeds: async () => {
    try {
      const saved = localStorage.getItem(scoped(FEEDS_KEY))
      // 한 번도 저장한 적이 없으면(처음 방문) 언론사 매체를 미리 연결해 둔다. 직접 지운 목록은 그대로 둔다.
      if (saved === null) return DEFAULT_PRESS.map((f, i) => ({ ...f, id: `default${i}`, enabled: true }))
      return JSON.parse(saved) as Feed[]
    } catch {
      return []
    }
  },
  saveFeeds: async (feeds) => {
    try {
      localStorage.setItem(scoped(FEEDS_KEY), JSON.stringify(feeds))
    } catch {
      throw new StorageError('저장 공간이 부족하거나 저장이 차단됐습니다.')
    }
  },
}

function serverRepo(db: NonNullable<typeof supabase>): Repo {
  const load = async () => {
    const { data, error } = await db.from('reports').select('data').order('confirmed_at')
    if (error) throw new StorageError('저장된 보고를 읽지 못했습니다.')
    return data.map((row) => row.data as Report)
  }
  return {
    mode: 'server',
    loadReports: load,
    saveReport: async (r) => {
      // 같은 id를 다시 저장해도 중복으로 쌓이지 않는다.
      const { error } = await db.from('reports').upsert({ id: r.id, confirmed_at: r.confirmedAt, data: r }, { onConflict: 'id', ignoreDuplicates: true })
      if (error) throw new StorageError('서버에 저장하지 못했습니다. 네트워크를 확인해 주세요.')
      return load()
    },
    loadFeeds: async () => {
      const { data, error } = await db.from('workspaces').select('feeds').maybeSingle()
      if (error) throw new StorageError('뉴스 소스 목록을 읽지 못했습니다.')
      return (data?.feeds as Feed[] | undefined) ?? []
    },
    saveFeeds: async (feeds) => {
      const { data: auth } = await db.auth.getUser()
      const { error } = await db.from('workspaces').upsert({ user_id: auth.user?.id, feeds })
      if (error) throw new StorageError('뉴스 소스를 저장하지 못했습니다.')
    },
  }
}

export const repo: Repo = supabase ? serverRepo(supabase) : localRepo
