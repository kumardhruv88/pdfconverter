import type { Metadata } from 'next'
import { ListPlus, Play, Save, Workflow } from 'lucide-react'
import { HowItWorks } from '@/components/demos/showcase'
import { PageHeader } from '@/components/page-header'
import { WorkflowBuilder } from '@/components/workflow-builder'

export const metadata: Metadata = { title: 'Workflows' }

export default function WorkflowsPage() {
  return (
    <div data-stock="organize" className="space-y-8 pt-8">
      <PageHeader stock="organize" icon={<Workflow aria-hidden size={30} strokeWidth={1.75} />} title="Workflows" summary="Chain tools, save the chain, and run it again on new files with one click." />
      <WorkflowBuilder />
      <div className="pt-10">
        <HowItWorks
          steps={[
            { icon: <ListPlus aria-hidden size={26} strokeWidth={1.75} />, title: 'Pick the tools', summary: 'Add steps in the order you need them.' },
            { icon: <Save aria-hidden size={26} strokeWidth={1.75} />, title: 'Save the workflow', summary: 'It stays in this browser, ready for next time.' },
            { icon: <Play aria-hidden size={26} strokeWidth={1.75} />, title: 'Run it on new files', summary: 'Each step hands its result to the next one.' },
          ]}
        />
      </div>
    </div>
  )
}
