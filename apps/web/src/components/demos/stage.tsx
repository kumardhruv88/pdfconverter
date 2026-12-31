'use client'

import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '@/i18n'

/**
 * Plays a little scene in a loop: `times[i]` is how long step i stays (ms). It runs only while it can be
 * seen. People who asked their system for less motion get the last step as a still picture.
 */
export function Stage({ times, className = '', children }: { times: number[]; className?: string; children: (step: number) => ReactNode }) {
  const { t } = useT()
  const box = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  const [seen, setSeen] = useState(false)
  const [playing, setPlaying] = useState(true)
  const last = times.length - 1

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPlaying(false)
      setStep(last)
    }
    const observer = new IntersectionObserver(([entry]) => setSeen(entry!.isIntersecting), { threshold: 0.35 })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [last])

  const wait = times[step]
  useEffect(() => {
    if (!seen || !playing) return
    const timer = setTimeout(() => setStep((s) => (s + 1) % times.length), wait)
    return () => clearTimeout(timer)
  }, [step, seen, playing, wait, times.length])

  return (
    <div ref={box} className={`relative ${className}`}>
      {/* a picture of the tool: the text next to it says the same in words */}
      <div aria-hidden className="h-full select-none">{children(step)}</div>
      <button
        type="button"
        aria-label={playing ? t('Pause the animation') : t('Play the animation')}
        onClick={() => setPlaying(!playing)}
        className="absolute bottom-3 right-3 z-20 grid h-8 w-8 place-items-center rounded-full bg-sheet/90 text-ink-2 shadow-sheet hover:text-accent"
      >
        {playing ? <Pause aria-hidden size={14} /> : <Play aria-hidden size={14} />}
      </button>
    </div>
  )
}

/** Grey lines that stand for text. */
export function Lines({ widths, className = '' }: { widths: number[]; className?: string }) {
  return (
    <div className={`space-y-2 ${className}`}>
      {widths.map((w, i) => <div key={i} className="h-1.5 rounded-full bg-rule" style={{ width: `${w}%` }} />)}
    </div>
  )
}

/** A signature that is written when `on` becomes true. */
export function Ink({ on, className = '' }: { on: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 120 40" className={className}>
      <path
        d="M6 30C14 6 24 4 22 16S10 36 20 32 34 14 38 18s-6 14 0 12 8-14 12-12-4 14 2 12 8-20 14-22-4 24 4 20 8-12 14-10 2 8 10 6 12-4 18-6"
        pathLength={1}
        fill="none"
        stroke="#1b2a6b"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeDasharray="1 1"
        strokeDashoffset={on ? 0 : 1.05}
        className={on ? 'transition-[stroke-dashoffset] duration-[1100ms] ease-out' : ''}
      />
    </svg>
  )
}
