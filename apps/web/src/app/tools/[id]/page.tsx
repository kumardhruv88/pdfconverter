import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { T } from '@/i18n'
import { ChatPanel } from '@/components/chat-panel'
import { CompareWorkspace } from '@/components/compare-workspace'
import { PiiWorkspace } from '@/components/pii-workspace'
import { ToolWorkspace } from '@/components/tool-workspace'
import { categories, categoryInk, getTool, tools } from '@/lib/tools'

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
  const category = categories.find((c) => c.id === tool.category)
  const Own = OWN_PAGE[tool.id]
  return (
    <div className="space-y-8 pt-12">
      <header className="space-y-2 border-l-[3px] pl-4" style={{ borderColor: categoryInk(tool.category) }}>
        <p className="text-sm text-ink-2"><T>{category?.name ?? ''}</T></p>
        <h1 className="font-display text-5xl tracking-tight"><T>{tool.name}</T></h1>
        <p className="text-lg text-ink-2"><T>{tool.summary}</T></p>
      </header>
      {Own ? <Own /> : <ToolWorkspace toolId={tool.id} />}
    </div>
  )
}
