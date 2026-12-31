import { Monitor, Server } from 'lucide-react'
import Link from 'next/link'
import { T } from '@/i18n'
import { AgentBar } from '@/components/agent-bar'
import { HeroDemo } from '@/components/demos/hero-demo'
import { Showcase } from '@/components/demos/showcase'
import { ToolDrift } from '@/components/demos/tool-drift'
import { Desk } from '@/components/desk'
import { ToolLibrary } from '@/components/tool-library'

export default function Home() {
  return (
    <div className="space-y-24 pt-8 lg:pt-12">
      <section className="space-y-10">
        <div className="grid items-center gap-x-12 gap-y-10 lg:grid-cols-2">
          <div className="min-w-0 space-y-6">
            <h1 className="text-balance font-display text-5xl leading-none sm:text-6xl xl:text-7xl">
              <T>Sort out any PDF.</T>
            </h1>
            <p className="max-w-md text-lg leading-relaxed text-ink-2">
              <T>Merge, sign, convert and edit for free, without an account. Many tools never upload your file.</T>
            </p>
            <Desk />
          </div>
          <HeroDemo />
        </div>
        <AgentBar />
        <ToolDrift />
      </section>

      <Showcase />

      <section className="space-y-8">
        <h2 className="font-display text-4xl leading-none sm:text-5xl"><T>Every tool</T></h2>
        <ToolLibrary />
      </section>

      <section className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        <Place icon={<Monitor aria-hidden size={26} strokeWidth={1.75} />} title="Tools that run on your device">
          <T>They process files inside your browser. The file is never uploaded, and we can’t see it.</T>
        </Place>
        <Place icon={<Server aria-hidden size={26} strokeWidth={1.75} />} title="Tools that run on the server">
          <T>They delete your files within one hour of finishing, and usually right after you receive the result.</T>{' '}
          <Link href="/privacy/" className="font-medium text-accent underline underline-offset-4"><T>Privacy</T></Link>
        </Place>
      </section>
    </div>
  )
}

function Place({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-5">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-stock text-accent">{icon}</span>
      <div>
        <h2 className="font-display text-2xl leading-tight"><T>{title}</T></h2>
        <p className="mt-2 max-w-md leading-relaxed text-ink-2">{children}</p>
      </div>
    </div>
  )
}
