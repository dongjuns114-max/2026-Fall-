// 선 아이콘. 외부 아이콘 묶음 없이 필요한 것만 직접 그린다.
const PATHS = {
  inbox: 'M4 4h16v16H4z M4 14h5l1.500 2.500h3L15 14h5',
  archive: 'M3 4h18v4H3z M5 8v12h14V8 M10 12h4',
  rss: 'M5 4a15 15 0 0 1 15 15 M5 11a8 8 0 0 1 8 8 M6 17.500a.5.5 0 1 0 .01 0',
  paste: 'M8 4h8v3H8z M8 5H5v16h14V5h-3 M9 12h6 M9 16h6',
  shield: 'M12 3l7 3v5c0 5-3 8-7 10c-4-2-7-5-7-10V6z M9 12l2 2l4-4',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 11v5 M12 8h.01',
  coin: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M14.500 9.500c-.5-1-1.500-1.500-2.500-1.500c-1.500 0-2.500.8-2.500 2s1 1.700 2.500 2s2.500.8 2.500 2s-1 2-2.500 2c-1 0-2-.5-2.500-1.500 M12 6.500V8 M12 16v1.500',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z M16 16l4.500 4.500',
}

export default function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
