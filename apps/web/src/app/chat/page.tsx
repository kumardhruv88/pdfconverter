import type { Metadata } from 'next'
import { PageHeader } from '@/components/page-header'
import { ToolIcon } from '@/components/tool-icon'
import { ChatPanel } from '@/components/chat-panel'

export const metadata: Metadata = { title: 'Chat with PDF' }

export default function ChatPage() {
  return (
    <div data-stock="intelligence" className="space-y-8 pt-8">
      <PageHeader stock="intelligence" icon={<ToolIcon id="chat" size={30} />} title="Chat with your PDF" summary="Ask a question and see where the document answers it, with page numbers. Reading and searching happen on your device." />
      <ChatPanel />
    </div>
  )
}
