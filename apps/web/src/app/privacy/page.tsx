import type { Metadata } from 'next'
import { T } from '@/i18n'

export const metadata: Metadata = { title: 'Privacy' }

export default function PrivacyPage() {
  return (
    <article className="max-w-2xl space-y-8 pt-16 text-lg leading-relaxed">
      <h1 className="font-display text-5xl leading-none sm:text-6xl"><T>Privacy</T></h1>
      <section>
        <h2 className="mb-1 font-display text-2xl"><T>Tools that run on your device</T></h2>
        <p><T>They process files inside your browser. The file is never uploaded, and we can’t see it.</T></p>
      </section>
      <section>
        <h2 className="mb-1 font-display text-2xl"><T>Tools that run on the server</T></h2>
        <p><T>They delete your files within one hour of finishing, and usually right after you receive the result.</T></p>
      </section>
      <section>
        <h2 className="mb-1 font-display text-2xl"><T>Chat, summaries, comparing and finding personal data</T></h2>
        <p><T>They work inside your browser. If this server has an AI model, you can choose to use it: then the text of the document (not the file) is sent to it, kept in memory for a chat, and deleted when you leave the page or after 24 hours. It is never sent to a third-party AI service.</T></p>
      </section>
      <section>
        <h2 className="mb-1 font-display text-2xl"><T>Scanning with your phone</T></h2>
        <p><T>The pictures go through our server to your computer. They are encrypted on the phone with a key that is only in the QR code, so we can’t see them. They are removed once received, or after 10 minutes.</T></p>
      </section>
      <p><T>No ads, no third-party trackers. Logs never contain file names, file content, passwords or prompts.</T></p>
    </article>
  )
}
