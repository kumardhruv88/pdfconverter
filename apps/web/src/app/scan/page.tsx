import type { Metadata } from 'next'
import { T } from '@/i18n'
import { PhoneSender } from '@/components/phone-sender'

export const metadata: Metadata = { title: 'Scan with your phone', robots: { index: false }, referrer: 'no-referrer' }

export default function ScanPage() {
  return (
    <div className="space-y-6 pt-10">
      <h1 className="font-display text-4xl tracking-tight"><T>Scan with your phone</T></h1>
      <PhoneSender />
    </div>
  )
}
