'use client'

import { useT } from '@/i18n'
import { getTool } from '@/lib/tools'
import { Balloon, Scenery } from '../images/art'
import { ToolIcon } from '../tool-icon'
import { Stage } from './stage'

const TOOLS = ['crop-image', 'edit-image', 'remove-background', 'meme']
const FILL = 'absolute inset-0 h-full w-full transition-all duration-700 ease-settle'

/** One picture goes through four tools. */
export function ImageDemo({ className = '' }: { className?: string }) {
  const { t: tr } = useT()
  return (
    <Stage times={[1700, 1700, 2000, 2400]} className={`panel overflow-hidden ${className}`}>
      {(step) => (
        <div>
          <div className="checks relative h-64 overflow-hidden sm:h-72">
            <Scenery className={`${FILL} ${step === 0 ? '' : 'scale-125'} ${step === 1 ? 'saturate-200' : ''} ${step === 2 ? 'opacity-0' : ''}`} />
            <Balloon className={`absolute left-1/2 top-[14%] h-[66%] -translate-x-1/2 transition-all duration-700 ease-settle ${step === 0 ? '' : 'scale-125'} ${step === 2 ? '-translate-y-3' : ''}`} />
            <span className={`absolute inset-x-[18%] inset-y-6 border-2 border-white shadow-[0_0_0_600px_rgb(26_33_81/0.5)] transition-opacity duration-500 ${step === 0 ? 'opacity-100' : 'opacity-0'}`} />
            <span className={`absolute inset-x-0 bottom-4 text-center font-[Impact,sans-serif] text-4xl uppercase text-white transition duration-500 ease-settle [text-shadow:0_0_5px_#000,0_2px_3px_#000] ${step === 3 ? 'scale-100 opacity-100' : 'scale-150 opacity-0'}`}>{tr('Monday, 9 am')}</span>
          </div>
          <div className="flex flex-wrap gap-2 p-4 pr-14">
            {TOOLS.map((id, i) => (
              <span key={id} className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition duration-500 ${step === i ? 'bg-stock text-stock-ink' : 'text-ink-2'}`}>
                <ToolIcon id={id} size={16} /> {tr(getTool(id)!.name)}
              </span>
            ))}
          </div>
        </div>
      )}
    </Stage>
  )
}
