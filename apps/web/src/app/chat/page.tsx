import type { Metadata } from 'next'
import { ComingSoon } from '@/components/coming-soon'

export const metadata: Metadata = { title: 'Chat with PDF' }

export default function ChatPage() {
  return (
    <ComingSoon title="Chat with your PDFs">
      <p>Ask questions across one or many documents. Every answer cites the page it came from, and Quire says when the answer isn’t in the document instead of guessing.</p>
      <p>It runs on a local AI model, so documents are never sent to an AI company.</p>
    </ComingSoon>
  )
}
