import type { CollectKind, Report } from '../types'

export type CollectRange =
  | { mode: 'hours'; hours: number }
  | { mode: 'custom'; start: Date; end: Date }

// 수집 범위. 시간 경계의 누락을 막기 위해 start를 overlapMinutes만큼 앞당겨 겹쳐 수집하고,
// 겹친 기사는 중복 검사에서 정리한다.
export function resolveCollectRange(range: CollectRange, now: Date, overlapMinutes = 0) {
  let start: Date
  let end: Date
  if (range.mode === 'hours') {
    if (!(range.hours > 0)) throw new Error('시간은 0보다 커야 합니다.')
    end = now
    start = new Date(now.getTime() - range.hours * 3600_000)
  } else {
    start = range.start
    end = range.end
  }
  if (!(start < end)) throw new Error('시작 시각은 종료 시각보다 앞서야 합니다.')
  return { start: new Date(start.getTime() - overlapMinutes * 60_000), end }
}

// 가장 최근에 지난 정시(예: 09시). 아직 그 시각 전이면 어제 그 시각.
export function latestClock(now: Date, hour: number): Date {
  const d = new Date(now)
  d.setHours(hour, 0, 0, 0)
  if (d >= now) d.setDate(d.getDate() - 1)
  return d
}

// "직전 보고 이후"의 시작 시각. 보고를 확정한 시각이 아니라, 보고에 담긴 마지막 수집의 종료 시각이다.
// 그 수집에 실패한 소스가 있었으면 시작 시각부터 다시 본다. 수집 기록이 없는 예전 보고만 있으면 확정 시각을 쓴다.
export function sinceStart(reports: Report[], kind: CollectKind): Date | null {
  const last = reports
    .flatMap((r) => r.collections ?? [])
    .filter((c) => c.kind === kind)
    .sort((a, b) => b.to.localeCompare(a.to))[0]
  if (last) return new Date(last.failed.length ? last.from : last.to)
  const legacy = reports.filter((r) => !r.collections).map((r) => r.confirmedAt).sort().pop()
  return legacy ? new Date(legacy) : null
}

// 원본과 수정본은 한 묶음이다. 버전이 같으면 나중에 확정한 것이 최신이다.
export function latestByRoot(reports: Report[]): Report[] {
  const latest = new Map<string, Report>()
  for (const r of reports) {
    const root = r.baseId ?? r.id
    const cur = latest.get(root)
    if (!cur || r.version > cur.version || (r.version === cur.version && r.confirmedAt > cur.confirmedAt)) latest.set(root, r)
  }
  return [...latest.values()]
}

// 예전 버전에서 수정본을 만들어도 번호가 겹치지 않게 묶음의 가장 큰 번호 다음을 쓴다.
export function nextVersion(reports: Report[], base: Report): number {
  const root = base.baseId ?? base.id
  return Math.max(base.version, ...reports.filter((r) => (r.baseId ?? r.id) === root).map((r) => r.version)) + 1
}

export type ArchiveScope =
  | { mode: 'last'; rounds: number } // 직전 1회차 / 최근 2회차(기본)
  | { mode: 'months'; months: number }
  | { mode: 'custom'; start: Date; end: Date }

// 과거 보고 비교 범위. "최근 N회차"는 날짜와 무관하게 확정 시각 기준 최신 N개다.
// 같은 회차의 수정본은 원본과 함께 한 회차로 취급해, 최신 버전만 비교 대상으로 삼는다.
export function pickReports(reports: Report[], scope: ArchiveScope, now: Date): Report[] {
  const list = latestByRoot(reports).sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
  if (scope.mode === 'last') return list.slice(0, scope.rounds)
  if (scope.mode === 'months') {
    const from = new Date(now)
    from.setMonth(from.getMonth() - scope.months)
    return list.filter((r) => new Date(r.confirmedAt) >= from && new Date(r.confirmedAt) <= now)
  }
  return list.filter((r) => {
    const t = new Date(r.confirmedAt)
    return t >= scope.start && t <= scope.end
  })
}
