// 이 기기에 저장하는 값을 로그인한 계정별로 나눈다. 계정이 바뀌어도 서로의 보고·설정·작성 중인 내용이 섞이지 않는다.
// 나누는 것은 화면 단위이며, 같은 브라우저 안의 저장 공간에 있다는 점은 같다(서버 저장이 아니다).
let suffix = ''

export const setAccount = (id: string) => { suffix = id ? `@${id}` : '' }
export const scoped = (key: string) => `${key}${suffix}`

// 현재 계정의 저장 항목만. 지우기 기능이 다른 계정의 데이터를 건드리지 않게 한다.
export const ownKeys = () =>
  Object.keys(localStorage).filter((k) => k.startsWith('brieflist.') && (suffix ? k.endsWith(suffix) : !k.includes('@')))

// 계정 구분이 생기기 전에 저장된 데이터는 이 브라우저에서 처음 로그인한 계정이 한 번만 넘겨받는다.
export function adoptLegacyData(id: string) {
  try {
    if (!id || localStorage.getItem('brieflist.migrated.v1')) return
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith('brieflist.') || k.includes('@') || k === 'brieflist.migrated.v1') continue
      const to = k.startsWith('brieflist.draft.v2.') ? `brieflist.draft.v2@${id}` : `${k}@${id}`
      if (localStorage.getItem(to) === null) localStorage.setItem(to, localStorage.getItem(k) ?? '')
      localStorage.removeItem(k)
    }
    localStorage.setItem('brieflist.migrated.v1', id)
  } catch { /* 저장이 막혀 있으면 넘기지 않는다 */ }
}
