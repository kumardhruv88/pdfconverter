import type { Metadata } from 'next'
import { Workflow } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { WorkflowBuilder } from '@/components/workflow-builder'

export const metadata: Metadata = { title: 'Workflows' }

export default function WorkflowsPage() {
  return (
    <div data-stock="organize" className="space-y-8 pt-8">
      <PageHeader stock="organize" icon={<Workflow aria-hidden size={30} strokeWidth={1.75} />} title="Workflows" summary="Chain tools, save the chain, and run it again on new files with one click." />
      <WorkflowBuilder />
    </div>
  )
}
