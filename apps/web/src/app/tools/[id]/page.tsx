import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ChatPanel } from '@/components/chat-panel'
import { CompareWorkspace } from '@/components/compare-workspace'
import { PageHeader } from '@/components/page-header'
import { PiiWorkspace } from '@/components/pii-workspace'
import { ToolIcon } from '@/components/tool-icon'
import { ToolWorkspace } from '@/components/tool-workspace'
import { getTool, tools } from '@/lib/tools'

/** Tools that show something instead of producing a file. */
const OWN_PAGE: Record<string, React.ComponentType> = { chat: ChatPanel, compare: CompareWorkspace, 'pii-scan': PiiWorkspace }

export const dynamicParams = false

/** One static, indexable page per registry tool (ADR-0004). */
export function generateStaticParams() {
  return tools.map((t) => ({ id: t.id }))
}

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = getTool((await params).id)
  return tool ? { title: tool.name, description: tool.summary } : {}
}

export default async function ToolPage({ params }: Props) {
  const tool = getTool((await params).id)
  if (!tool) notFound()
  const Own = OWN_PAGE[tool.id]
  return (
    // everything on the page takes the colour of the tool's family
    <div data-stock={tool.category} className="space-y-8 pt-8">
      <PageHeader stock={tool.category} icon={<ToolIcon id={tool.id} size={30} />} title={tool.name} summary={tool.summary} />
      {Own ? <Own /> : <ToolWorkspace toolId={tool.id} />}
    </div>
  )
}
