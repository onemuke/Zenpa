import type { ReactNode } from 'react'
import type { BrandIconId } from '../data/icon-catalog'

const marks = {
  'brand-chatgpt': <>
    <circle cx="24" cy="24" r="21" fill="#d5f5e8" strokeWidth="2" />
    {Array.from({ length: 6 }, (_, index) => <path key={index} transform={`rotate(${index * 60} 24 24)`}
      d="M25 29l-9-5v-8.5a8 8 0 0 1 14-5" fill="none" strokeWidth="2.6" />)}
  </>,
  'brand-gemini': <>
    <path d="M24 3c2 13 9 19 21 21-13 2-19 9-21 21-2-13-9-19-21-21C16 22 22 15 24 3Z" fill="#91b6ff" />
    <path d="M24 5c1 8 5 14 12 17-7 0-14 5-17 11-3-5-8-8-14-9 10-2 16-8 19-19Z"
      fill="#cc9cff" stroke="none" />
    <path d="M36 7v9m-4-5h8" fill="none" />
  </>,
  'brand-claude': <>
    <circle cx="24" cy="24" r="20" fill="#f4a978" strokeWidth="2" />
    <path d="M24 23l2-13m0 13 9-9m-9 10 13-2m-13 3 10 6m-12-5 5 12m-6-12-2 13m0-13-10 8m9-10-12 2m13-4-9-5m11 5-6-11"
      fill="none" strokeWidth="2.7" />
  </>,
  'brand-cursor': <>
    <path d="M24 4l17 10v20L24 44 7 34V14Z" fill="#e1e5ea" />
    <path d="m7 14 17 10 17-10M24 24v20" fill="none" />
    <path d="M41 14v20L24 44V24Z" fill="#8893a3" />
    <path d="M32 9 16 30l25-16Z" fill="#fff" strokeWidth="1.5" />
  </>,
  'brand-perplexity': <>
    <rect x="5" y="5" width="38" height="38" rx="7" fill="#a6e8de" />
    <path d="M24 11v27m0-16L14 13v13h20V13l-10 9Zm-11 4h22v10l-11-9-11 9Z" fill="none" strokeWidth="2" />
  </>,
  'brand-youtube': <>
    <rect x="4" y="10" width="40" height="28" rx="8" fill="#ff4a48" />
    <path d="M20 17l12 7-12 7Z" fill="#fff" strokeWidth="2" />
  </>,
  'brand-netflix': <>
    <rect x="6" y="5" width="36" height="38" rx="5" fill="#242424" />
    <path d="M15 36V12h6l12 24h-6L21 23v12Zm12-24h6v20l-6-11Z" fill="#ff5757" stroke="none" />
  </>,
  'brand-spotify': <>
    <circle cx="24" cy="24" r="20" fill="#54eb8b" />
    <path d="M13 19c7-3 16-2 23 2m-21 4c6-2 13-1 18 2m-16 4c5-1 10-1 14 2" fill="none" strokeWidth="2.7" />
  </>,
  'brand-bilibili': <>
    <path d="M20 14 15 7m14 7 6-7M12 39l-2 3m26-3 2 3" fill="none" />
    <rect x="5" y="14" width="38" height="25" rx="7" fill="#ffa9cb" />
    <path d="m12 23 7 3m10 0 7-3m-16 7q2 4 4 0 2 4 4 0" fill="none" />
  </>,
  'brand-qqmusic': <>
    <circle cx="24" cy="24" r="19" fill="#fff080" />
    <path d="M23 16v13c-2-1-7 0-8 3-1 4 6 5 9 1 1-1 2-2 2-4v-8l8 2v-6l-11-4Z" fill="#58df7e" strokeWidth="2" />
  </>,
  'brand-netease': <>
    <circle cx="24" cy="24" r="19" fill="#f65056" />
    <path d="M33 15c-4-4-10-1-7 4l4 8c2 5-2 9-8 8-7-1-9-7-5-11 2-2 6-2 8 0 3 4-3 8-5 5"
      fill="none" stroke="#fff" strokeWidth="2.8" />
  </>,
  'brand-tencentvideo': <>
    <path d="M8 10q0-5 5-3l27 14q5 3 0 6L13 41q-5 2-5-3Z" fill="#30d782" />
    <path d="m10 9 30 14-25-4Z" fill="#ffdc59" stroke="none" />
    <path d="M16 18l13 6-13 7Z" fill="#fff" strokeWidth="1.8" />
  </>,
  'brand-iqiyi': <>
    <rect x="4" y="10" width="40" height="28" rx="7" fill="#53df77" />
    <path d="M10 23v7m0-11v1m4 3q0-3 3-3t3 3v4q0 3-3 3t-3-3Zm4 5 3 3m2-11v10m3-10 4 5 4-5m-4 5v5m7-10v10"
      fill="none" strokeWidth="1.8" />
  </>,
  'brand-weread': <>
    <rect x="5" y="5" width="38" height="38" rx="9" fill="#428cff" />
    <path d="M24 18c-4-4-9-5-14-4l2 16c5-1 9 1 12 4 3-3 7-5 12-4l2-16c-5-1-10 0-14 4Zm0 0v16"
      fill="#fff" strokeWidth="2" />
  </>,
  'brand-playstation': <>
    <circle cx="24" cy="24" r="20" fill="#bfdbff" />
    <path d="M23 35V11l8 3q5 2 5 7 0 4-6 3v-6l-2-1v20Zm-3-4-6 2 6 2v4l-9-3q-4-2-1-5l10-4Zm10 2 4-1-3-1v-4l8 2q5 2 1 5l-10 4Z"
      fill="#2562b4" strokeWidth="1.2" />
  </>,
  'brand-nintendo': <>
    <rect x="6" y="8" width="36" height="32" rx="11" fill="#ff7d82" />
    <path d="M23 9v30H17A10 10 0 0 1 7 29V19A10 10 0 0 1 17 9Z" fill="#fff" />
    <circle cx="15.5" cy="19" r="3.7" fill="#111" stroke="none" />
    <circle cx="32" cy="28" r="3.7" fill="#111" stroke="none" />
  </>,
  'brand-steam': <>
    <circle cx="24" cy="24" r="20" fill="#243e63" />
    <path d="m7 29 10 4 11-10" fill="none" stroke="#fff" strokeWidth="4" />
    <circle cx="18" cy="33" r="5" fill="#d2edff" stroke="#fff" strokeWidth="2" />
    <circle cx="31" cy="20" r="8" fill="#243e63" stroke="#fff" strokeWidth="3" />
    <circle cx="31" cy="20" r="3" fill="#d2edff" stroke="none" />
  </>,
  'brand-apple': <>
    <path d="M25 14q1-8 10-9-1 8-10 9Z" fill="#a5d9f7" />
    <path d="M23 17c-11-7-18 2-16 12 1 7 5 13 10 13 3 0 4-2 7-2 4 0 5 2 8 2 5 0 8-6 9-11-8-2-10-10-4-15-5-4-9-2-14 1Z" fill="#a5d9f7" />
  </>,
  'brand-github': <>
    <circle cx="24" cy="24" r="20" fill="#31343b" />
    <path d="M15 17q-1-4 0-6 4 0 7 3h4q3-3 7-3 1 3 0 6c7 9 0 14-6 15q3 2 2 8H19v-5q-5 2-8-4l2-1q3 4 7 3l1-1c-8-2-11-8-6-15Z"
      fill="#fff" stroke="none" />
  </>,
  'brand-x': <>
    <rect x="5" y="5" width="38" height="38" rx="7" fill="#222" />
    <path d="M14 34 34 14" fill="none" stroke="#fff" strokeWidth="2.6" />
    <path d="M13 14h6l16 20h-6Z" fill="#222" stroke="#fff" strokeWidth="2" />
  </>,
  'brand-notion': <>
    <path d="m7 11 25-5 9 7v25l-26 4-8-8Z" fill="#fff" />
    <path d="m7 11 8 7 26-5M15 18v24" fill="none" strokeWidth="2" />
    <path d="M20 35V22l3-.5 9 11v-12h3v15l-3 .5-9-11v10Z" fill="#111" stroke="none" />
  </>,
} satisfies Record<BrandIconId, ReactNode>

export function BrandIcon({ name, size }: { name: BrandIconId; size: number }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false"
    data-icon={name} fill="none" stroke="#111" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    {marks[name]}
  </svg>
}
