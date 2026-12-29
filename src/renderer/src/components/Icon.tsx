const gear = Array.from({ length: 32 }, (_, i) => {
  const radius = i % 4 < 2 ? 10 : 8
  const angle = (i + 0.5) * Math.PI / 16
  return `${i ? 'L' : 'M'}${(12 + Math.cos(angle) * radius).toFixed(2)} ${(12 + Math.sin(angle) * radius).toFixed(2)}`
}).join(' ') + 'Z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'
const PATHS = {
  settings: gear,
  cards: 'M8 3h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM6 6.5L4.4 7a2 2 0 0 0-1.3 2.5l3.2 10.8a2 2 0 0 0 2.5 1.3l4-1.2M13 8l1 2.2 2.3.3-1.7 1.6.4 2.4-2-1.2-2 1.2.4-2.4-1.7-1.6 2.3-.3z',
  bug: 'M8 9h8v8a4 4 0 0 1-8 0V9zM9 9V7a3 3 0 0 1 6 0v2M4 11h4M16 11h4M3 16h5M16 16h5M6 22l3-3M18 22l-3-3M9 4L7 2M15 4l2-2M12 10v10',
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  grid: 'M4 4h6v7H4zM14 4h6v7h-6zM4 15h6v5H4zM14 15h6v5h-6z',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7z',
  gamepad: 'M6 12h4M8 10v4M15 13h.01M18 11h.01M17.3 5H6.7a4 4 0 0 0-4 3.6l-.9 9A2 2 0 0 0 3.8 20c.8 0 1.5-.4 1.8-1.1L7 16h10l1.4 2.9a2 2 0 0 0 1.8 1.1 2 2 0 0 0 2-2.4l-.9-9A4 4 0 0 0 17.3 5z',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  banners: 'M4 4h16v7H4zM4 14h16v6H4z',
  panel: 'M4 4h16v16H4zM9 4v16',
  compass:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z',
  sliders:'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  gift: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C10.5 3.5 7 2.5 6.6 4.8 6.4 6.4 8.5 7 12 7zM12 7c1.5-3.5 5-4.5 5.4-2.2C17.6 6.4 15.5 7 12 7z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z',
  back: 'M15 18l-6-6 6-6',
  forward: 'M9 18l6-6-6-6',
  chevron: 'M6 9l6 6 6-6',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  plus: 'M12 5v14M5 12h14',
  check: 'M20 6L9 17l-5-5',
  x: 'M18 6L6 18M6 6l12 12',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  warn: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  image: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9h.01',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  pause: 'M8 5v14M16 5v14',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  dice: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  star: 'M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4',
  volume: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15a2 2 0 0 1 2-2h1v7H6a2 2 0 0 1-2-2zM20 15a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2z',
  power: 'M12 3v8M7.1 6.3a7.5 7.5 0 1 0 9.8 0',
  exit: 'M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  stop: 'M7 7h10v10H7z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6M10 17h4',
  monitor: 'M3 5h18v11H3zM8 20h8M12 16v4',
  save: 'M5 3h11l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 1-2zM8 3v5h7V3M7 21v-7h10v7'
} as const

export type IconName = keyof typeof PATHS | 'play'

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  if (name === 'play')
    return (
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className={className}>
        <path d="M6 3.5v17l14-8.5z" fill="currentColor" />
      </svg>
    )
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? 'ic ' + className : 'ic'}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
