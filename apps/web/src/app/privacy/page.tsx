import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Privacy' }

export default function PrivacyPage() {
  return (
    <article className="max-w-2xl space-y-5 pt-16 text-lg leading-relaxed">
      <h1 className="font-display text-5xl tracking-tight">Privacy</h1>
      <p><strong>Tools marked “runs on your device”</strong> process files inside your browser. The file is never uploaded, and we can’t see it.</p>
      <p><strong>Server tools</strong> delete your files within one hour of finishing, and usually right after you receive the result.</p>
      <p><strong>Chat, summaries, comparing and finding personal data</strong> work inside your browser. If this server has an AI model, you can choose to use it: then the text of the document (not the file) is sent to it, kept in memory for a chat, and deleted when you leave the page or after 24 hours. It is never sent to a third-party AI service.</p>
      <p>No ads, no third-party trackers. Logs never contain file names, file content, passwords or prompts.</p>
    </article>
  )
}
