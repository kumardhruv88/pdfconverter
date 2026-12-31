/** Drawn examples for the image tools: no photos to load, and they move when a card is pointed at. */

export function Scenery({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" preserveAspectRatio="xMidYMid slice" className={className}>
      <rect width="160" height="110" fill="#bfe2ff" />
      <circle cx="122" cy="28" r="13" fill="#ffcf4a" />
      <path d="M0 74 44 36l30 28 24-18 62 40v24H0z" fill="#6fb98a" />
      <path d="M0 90c30-14 62-12 92-4s46 6 68-2v26H0z" fill="#2f8f63" />
    </svg>
  )
}

export function Person({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" preserveAspectRatio="xMidYMax slice" className={className}>
      <path d="M44 110c0-26 14-38 36-38s36 12 36 38z" fill="#2f49f5" />
      <path d="M72 62h16v14c0 5-16 5-16 0z" fill="#c98a62" />
      <circle cx="80" cy="46" r="20" fill="#e2a77e" />
      <path d="M59 46c-3-20 10-28 22-27s22 9 20 27c-4-9-11-13-20-13s-17 4-22 13z" fill="#43261a" />
      <circle cx="73" cy="47" r="2" fill="#1a2151" />
      <circle cx="87" cy="47" r="2" fill="#1a2151" />
      <path d="M73 55c4 4 10 4 14 0" stroke="#1a2151" strokeWidth="2" fill="none" strokeLinecap="round" />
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
        <Person className={FILL} />
      </>
    case 'watermark-image':
      return <>
        {photo}
        <span className={`absolute bottom-4 right-5 font-display text-xl text-white [text-shadow:0_1px_6px_rgb(0_0_0/.5)] ${MOVE} group-hover:-translate-x-6 group-hover:-translate-y-8 group-hover:-rotate-12 group-hover:scale-150`}>{'© Asha'}</span>
      </>
    case 'meme':
      return <>
        <Scenery className={FILL} /><Person className={FILL} />
        {['top-2 group-hover:scale-110', 'bottom-2 group-hover:scale-110'].map((at, i) => (
          <span key={at} className={`absolute inset-x-0 ${at} text-center font-[Impact,sans-serif] text-2xl uppercase text-white [text-shadow:0_0_4px_#000,0_2px_2px_#000] ${MOVE}`}>{['One does not simply', 'send 40 MB'][i]}</span>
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
        <span className={`absolute left-1/2 top-[42%] h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white backdrop-blur-[3px] ${MOVE} group-hover:backdrop-blur-lg`} />
      </>
    default:
      return photo
  }
}
