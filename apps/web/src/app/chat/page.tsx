import type { Metadata } from 'next'
import { T } from '@/i18n'
import { ChatPanel } from '@/components/chat-panel'

export const metadata: Metadata = { title: 'Chat with PDF' }

export default function ChatPage() {
  return (
    <div className="space-y-8 pt-12">
      <header className="space-y-2">
        <h1 className="font-display text-5xl tracking-tight"><T>Chat with your PDF</T></h1>
        <p className="max-w-2xl text-lg text-ink-2"><T>Ask a question and see where the document answers it, with page numbers. Reading and searching happen on your device.</T></p>
      </header>
      <ChatPanel />
    </div>
  )
}
