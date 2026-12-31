import Link from 'next/link'
import type { ReactNode } from 'react'
import { T } from '@/i18n'
import { ChatDemo } from './chat-demo'
import { ImageDemo } from './image-demo'
import { SignDemo } from './sign-demo'
import { WorkflowDemo } from './workflow-demo'

/** Four features at work. The cards rise while they are scrolled into view. */
export function Showcase() {
  return (
    <div className="space-y-8 lg:space-y-12">
      <Feature stock="intelligence" href="/chat/" title="Ask your PDF a question" summary="It finds the passages that answer you, with page numbers. The file stays on your device." label="Open Chat">
        <ChatDemo />
      </Feature>
      <Feature flip stock="organize" href="/workflows/" title="Set up the steps once" summary="Chain the tools you use every week and run them on new files with one click." label="Build a workflow">
        <WorkflowDemo className="!bg-sheet shadow-sheet" />
      </Feature>
      <Feature stock="security" href="/tools/sign/" title="Collect signatures" summary="Mark where each person signs and pass the file on. Nobody needs an account." label="Ask for signatures">
        <SignDemo />
      </Feature>
      <Feature flip stock="images" href="/images/" title="Pictures too" summary="Crop, retouch, cut out, caption and convert photos, many at once if you like. They stay on your device." label="Open image tools">
        <ImageDemo />
      </Feature>
    </div>
  )
}

type FeatureProps = { stock: string; href: string; title: string; summary: string; label: string; flip?: boolean; children: ReactNode }

function Feature({ stock, href, title, summary, label, flip, children }: FeatureProps) {
  return (
    <article data-stock={stock} className="reveal folded grid items-center gap-8 p-6 [--fold-size:3.5rem] sm:p-10 lg:grid-cols-12 lg:p-12">
      <div className={`lg:col-span-5 ${flip ? 'lg:order-last lg:pl-4' : ''}`}>
        <h2 className="pr-10 font-display text-4xl leading-none sm:text-5xl"><T>{title}</T></h2>
        <p className="mt-4 max-w-md text-lg leading-relaxed"><T>{summary}</T></p>
        <Link href={href} className="press mt-6 inline-block rounded-full bg-accent px-6 py-2.5 font-medium text-on-accent"><T>{label}</T></Link>
      </div>
      <div className="min-w-0 lg:col-span-7">{children}</div>
    </article>
  )
}

/** The three moments of using a feature, in order. */
export function HowItWorks({ steps }: { steps: { title: string; summary: string; icon: ReactNode }[] }) {
  return (
    <section className="space-y-6">
      <h2 className="font-display text-3xl leading-none sm:text-4xl"><T>How it works</T></h2>
      <ol className="grid gap-5 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="reveal panel p-6" style={{ '--late': `${i * 7}%` } as React.CSSProperties}>
            <span className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-stock text-stock-ink">{s.icon}</span>
            <h3 className="font-display text-2xl leading-tight"><T>{s.title}</T></h3>
            <p className="mt-2 leading-relaxed text-ink-2"><T>{s.summary}</T></p>
          </li>
        ))}
      </ol>
    </section>
  )
}
