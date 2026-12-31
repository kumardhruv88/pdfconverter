import type { Metadata } from 'next'
import { PageHeader } from '@/components/page-header'
import { ToolLibrary } from '@/components/tool-library'

export const metadata: Metadata = { title: 'All tools' }

export default function ToolsPage() {
  return (
    <div className="space-y-6 pt-8">
      <PageHeader title="Every tool" />
      <ToolLibrary searchable />
    </div>
  )
}
