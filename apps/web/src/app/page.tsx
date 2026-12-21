import { T } from '@/i18n'
import { AgentBar } from '@/components/agent-bar'
import { Desk } from '@/components/desk'
import { ToolLibrary } from '@/components/tool-library'

export default function Home() {
  return (
    <div className="space-y-16 pt-16">
      <section className="space-y-6">
        <h1 className="max-w-3xl font-display text-5xl leading-[1.05] tracking-tight md:text-6xl">
          <T>Drop a PDF, Office file or image anywhere.</T>
        </h1>
        <Desk />
        <AgentBar />
      </section>
      <section className="space-y-4">
        <h2 className="text-sm uppercase tracking-widest text-ink-2"><T>Library</T></h2>
        <ToolLibrary />
      </section>
    </div>
  )
}
