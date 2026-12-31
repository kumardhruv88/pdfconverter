'use client'

import { memo, useId, type CSSProperties } from 'react'

/** Drawn examples for the image tools: no photos to load, and they move when a card is pointed at. */

type Layer = 'sky' | 'far' | 'near'

/** A lake in the morning. One layer at a time where the layers have to move on their own. */
export const Scenery = memo(function Scenery({ className = '', layer }: { className?: string; layer?: Layer }) {
  const id = useId()
  const has = (l: Layer) => !layer || layer === l
  const fade = (name: string, from: string, to: string) => (
    <linearGradient id={`${id}${name}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient>
  )
  const fill = (name: string) => `url(#${id}${name})`
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" className={className}>
      <defs>
        {fade('sky', '#a9d2ff', '#ffe6d2')}{fade('far', '#a7b6ec', '#d5cdee')}{fade('mid', '#7d97dd', '#b3b9e8')}
        {fade('hill', '#4f9a8f', '#83c0a2')}{fade('lake', '#bcd9fb', '#7fb0ee')}{fade('front', '#1f6a5c', '#12473f')}
        <radialGradient id={`${id}sun`}><stop offset="0" stopColor="#fff6d6" /><stop offset=".35" stopColor="#ffd873" /><stop offset="1" stopColor="#ffd873" stopOpacity="0" /></radialGradient>
      </defs>
      {has('sky') && <>
        <rect width="320" height="200" fill={fill('sky')} />
        <circle cx="236" cy="70" r="44" fill={fill('sun')} />
        <g fill="#fff" opacity=".75"><path d="M40 46c2-9 14-10 17-3 8-5 17 1 15 9H33c-3-4 1-8 7-6zM150 28c1-6 10-7 12-2 6-3 12 1 10 6h-27c-2-2 1-5 5-4z" /></g>
      </>}
      {has('far') && <>
        <path d="M0 128 34 92l20 17 38-46 30 38 22-20 40 44 34-30 36 34 28-22 38 30v63H0z" fill={fill('far')} />
        <path d="M92 63 78 80l9-3 6 5 7-6 8 4zM154 89l-10-8-8 7 8-1 4 4z" fill="#fff" opacity=".8" />
        <path d="M0 142 46 112l34 24 46-30 44 32 52-26 40 24 58-20v84H0z" fill={fill('mid')} />
      </>}
      {has('near') && <>
        <path d="M0 146c60-14 100 2 150-4s110-14 170 0v58H0z" fill={fill('hill')} />
        <path d="M0 158c70-7 240-7 320 0v42H0z" fill={fill('lake')} />
        <path d="M206 160h60M214 165h44M222 170h28" stroke="#fff3cf" strokeWidth="1.6" strokeLinecap="round" opacity=".9" />
        <path d="M0 176c40-10 74-4 104 4s70 14 104 8 76-16 112-8v20H0z" fill={fill('front')} />
        <path d="m18 182 7-26 7 26zM30 184l9-34 9 34zM46 186l6-22 6 22zM276 182l8-30 8 30zM290 184l7-24 7 24z" fill="#12473f" />
      </>}
    </svg>
  )
})

/** What the photo is about: the thing that is cut out. */
export const Balloon = memo(function Balloon({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 100 136" className={className} style={style}>
      <path d="M50 4C22 4 6 24 6 47c0 22 20 38 32 54h24c12-16 32-32 32-54C94 24 78 4 50 4z" fill="#ff6f5e" />
      <path d="M50 4C34 4 24 24 24 47c0 22 12 38 18 54h16c6-16 18-32 18-54C76 24 66 4 50 4z" fill="#ffcf4a" />
      <path d="M50 4c-7 0-12 20-12 43 0 22 5 38 8 54h8c3-16 8-32 8-54C62 24 57 4 50 4z" fill="#2f49f5" />
      <path d="M22 18C12 27 9 38 11 50" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".55" />
      <path d="M40 101l3 15M60 101l-3 15" stroke="#7a4a21" strokeWidth="1.6" />
      <path d="M39 100h22v4H39z" fill="#e2553f" />
      <path d="M41 116h18l-2 14c0 2-1 3-3 3h-8c-2 0-3-1-3-3z" fill="#a9682f" />
      <path d="M41.6 120.500h16.800M42.300 125.500h15.400" stroke="#7a4a21" strokeWidth="1.300" />
    </svg>
  )
})

/** A face for the tools that look for one. Always whole: the head must not be cut off in a wide frame. */
export function Person({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" preserveAspectRatio="xMidYMax meet" className={className}>
      <path d="M36 110c0-25 16-36 44-36s44 11 44 36z" fill="#ff6f5e" />
      <path d="M66 74c4 8 24 8 28 0l-6-3H72z" fill="#fff" />
      <path d="M71 58h18v14c0 7-18 7-18 0z" fill="#c98a62" />
      <path d="M56 40C52 14 72 6 84 10c16-4 26 12 20 32l-4 12H60z" fill="#2d1b14" />
      <path d="M61 40c0-10 8-16 19-16s19 6 19 16c0 14-8 25-19 25S61 54 61 40z" fill="#e8b08a" />
      <path d="M60 38c10-2 18-7 22-14 4 6 10 10 18 12-1-12-8-19-20-19s-19 8-20 21z" fill="#2d1b14" />
      <path d="M69 39c2-2 5-2 7 0M84 39c2-2 5-2 7 0" stroke="#2d1b14" strokeWidth="1.800" fill="none" strokeLinecap="round" />
      <circle cx="72.500" cy="44" r="2" fill="#1a2151" /><circle cx="87.500" cy="44" r="2" fill="#1a2151" />
      <circle cx="68" cy="51" r="3" fill="#f58f7c" opacity=".5" /><circle cx="92" cy="51" r="3" fill="#f58f7c" opacity=".5" />
      <path d="M73 54c4 4.500 10 4.500 14 0-1 5-13 5-14 0z" fill="#fff" stroke="#a34a3c" strokeWidth="1.200" strokeLinejoin="round" />
    </svg>
  )
}

const FILL = 'absolute inset-0 h-full w-full'
const MOVE = 'transition-all duration-500 ease-settle'
const tag = 'absolute rounded-full bg-sheet px-3 py-1 text-sm font-semibold text-stock-ink shadow-lift'

/** One small scene per tool. Decoration: the card says in words what the tool does. */
export function ImageArt({ id }: { id: string }) {
  const photo = <Scenery className={FILL} />
  switch (id) {
    case 'compress-image':
      return <>
        <div className={`absolute inset-4 overflow-hidden rounded-xl shadow-lift ${MOVE} group-hover:inset-x-20 group-hover:inset-y-10`}>{photo}</div>
        <span className={`${tag} bottom-3 right-3 group-hover:opacity-0 ${MOVE}`}>{'4.2 MB'}</span>
        <span className={`${tag} bottom-3 right-3 opacity-0 group-hover:opacity-100 ${MOVE}`}>{'0.9 MB'}</span>
      </>
    case 'resize-image':
      return <div className={`absolute left-5 top-5 h-[72%] w-[70%] border-2 border-dashed border-stock-ink ${MOVE} group-hover:h-[45%] group-hover:w-[44%]`}>
        <div className="absolute inset-0 overflow-hidden">{photo}</div>
        <span className="absolute -bottom-2 -right-2 h-4 w-4 rounded-full border-2 border-sheet bg-accent" />
      </div>
    case 'crop-image':
      return <>
        {photo}
        <span className={`absolute inset-x-12 inset-y-7 border-2 border-white shadow-[0_0_0_200px_rgb(26_33_81/0.5)] ${MOVE} group-hover:inset-x-20 group-hover:inset-y-5 group-hover:translate-x-8`} />
      </>
    case 'image-to-jpg':
    case 'jpg-to-image': {
      const [from, to] = id === 'image-to-jpg' ? ['PNG', 'JPG'] : ['JPG', 'GIF']
      return <>
        <div className={`absolute left-[14%] top-5 h-24 w-28 -rotate-6 overflow-hidden rounded-xl shadow-lift ${MOVE} group-hover:-translate-x-3 group-hover:-rotate-12`}>{photo}<span className={`${tag} bottom-2 left-2`}>{from}</span></div>
        <div className={`absolute bottom-5 right-[14%] h-24 w-28 rotate-6 overflow-hidden rounded-xl shadow-lift ${MOVE} group-hover:translate-x-3 group-hover:rotate-0 group-hover:scale-110`}>{photo}<span className={`${tag} bottom-2 left-2`}>{to}</span></div>
      </>
    }
    case 'edit-image':
      return <>
        <Scenery className={`${FILL} saturate-50 ${MOVE} group-hover:saturate-200`} />
        <span className={`absolute left-6 top-5 text-4xl ${MOVE} group-hover:rotate-12 group-hover:scale-125`}>😎</span>
        <span className="absolute inset-x-6 bottom-5 h-2 rounded-full bg-sheet"><span className={`absolute -top-1.5 left-1/4 h-5 w-5 rounded-full bg-accent shadow-lift ${MOVE} group-hover:left-3/4`} /></span>
      </>
    case 'upscale-image':
      return <>
        <Scenery className={`${FILL} scale-125 blur-[5px]`} />
        <Scenery className={`${FILL} scale-125 [clip-path:inset(0_50%_0_0)] ${MOVE} group-hover:[clip-path:inset(0_0_0_0)]`} />
        <span className={`absolute inset-y-0 left-1/2 w-0.5 bg-white ${MOVE} group-hover:left-full`} />
      </>
    case 'remove-background':
      return <>
        <span className="checks absolute inset-0" />
        <Scenery className={`${FILL} [clip-path:inset(0_50%_0_0)] ${MOVE} group-hover:[clip-path:inset(0_100%_0_0)]`} />
        <Balloon className={`absolute left-1/2 top-4 h-[86%] -translate-x-1/2 ${MOVE} group-hover:-translate-y-2 group-hover:scale-110`} />
      </>
    case 'watermark-image':
      return <>
        {photo}
        <span className={`absolute bottom-4 right-5 font-display text-xl text-white [text-shadow:0_1px_6px_rgb(0_0_0/.5)] ${MOVE} group-hover:-translate-x-6 group-hover:-translate-y-8 group-hover:-rotate-12 group-hover:scale-150`}>{'© Asha'}</span>
      </>
    case 'meme':
      return <>
        <Scenery className={FILL} /><Balloon className={`absolute left-1/2 top-[18%] h-[62%] -translate-x-1/2 ${MOVE} group-hover:-translate-y-2`} />
        {['top-2 group-hover:scale-110', 'bottom-2 group-hover:scale-110'].map((at, i) => (
          <span key={at} className={`absolute inset-x-0 ${at} text-center font-[Impact,sans-serif] text-2xl uppercase text-white [text-shadow:0_0_4px_#000,0_2px_2px_#000] ${MOVE}`}>{['Me after sending', 'one small PDF'][i]}</span>
        ))}
      </>
    case 'rotate-image':
      return <div className={`absolute left-1/2 top-1/2 h-24 w-36 -translate-x-1/2 -translate-y-1/2 -rotate-12 overflow-hidden rounded-xl shadow-lift ${MOVE} group-hover:rotate-90`}>{photo}</div>
    case 'html-to-image':
      return <div className={`absolute inset-x-8 top-6 h-full overflow-hidden rounded-t-xl bg-sheet shadow-lift ${MOVE} group-hover:top-3`}>
        <div className="flex gap-1.5 bg-rule p-2.5">{[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 rounded-full bg-sheet" />)}</div>
        <div className="relative m-3 h-14 overflow-hidden rounded-lg">{photo}</div>
        <div className="mx-3 space-y-2">{[100, 80].map((w) => <div key={w} className="h-1.5 rounded-full bg-rule" style={{ width: `${w}%` }} />)}</div>
      </div>
    case 'blur-faces':
      return <>
        <Scenery className={FILL} /><Person className={FILL} />
        <span className={`absolute left-1/2 top-[42%] h-24 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white backdrop-blur-[3px] ${MOVE} group-hover:backdrop-blur-lg`} />
      </>
    default:
      return photo
  }
}
