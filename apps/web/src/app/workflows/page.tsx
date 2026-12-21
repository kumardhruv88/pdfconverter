import type { Metadata } from 'next'
import { T } from '@/i18n'
import { WorkflowBuilder } from '@/components/workflow-builder'

export const metadata: Metadata = { title: 'Workflows' }

export default function WorkflowsPage() {
  return (
    <div className="space-y-8 pt-12">
      <header className="space-y-2">
        <h1 className="font-display text-5xl tracking-tight"><T>Workflows</T></h1>
        <p className="max-w-2xl text-lg text-ink-2"><T>Chain tools, save the chain, and run it again on new files with one click.</T></p>
      </header>
      <WorkflowBuilder />
    </div>
  )
}
