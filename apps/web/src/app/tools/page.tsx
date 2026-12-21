import type { Metadata } from 'next'
import { T } from '@/i18n'
import { ToolLibrary } from '@/components/tool-library'

export const metadata: Metadata = { title: 'All tools' }

export default function ToolsPage() {
  return (
    <div className="space-y-8 pt-12">
      <h1 className="font-display text-5xl tracking-tight"><T>Every tool</T></h1>
      <ToolLibrary searchable />
    </div>
  )
}
