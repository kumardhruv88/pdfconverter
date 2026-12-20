import type { Metadata } from 'next'
import { ComingSoon } from '@/components/coming-soon'

export const metadata: Metadata = { title: 'Workflows' }

export default function WorkflowsPage() {
  return (
    <ComingSoon title="Workflows">
      <p>Chain tools such as OCR → Compress → Watermark → Protect, save the chain, and run it again in one step.</p>
      <p>You can already ask the agent on the desk to plan one for you.</p>
    </ComingSoon>
  )
}
