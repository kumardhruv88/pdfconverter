import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Privacy' }

export default function PrivacyPage() {
  return (
    <article className="max-w-2xl space-y-5 pt-16 text-lg leading-relaxed">
      <h1 className="font-display text-5xl tracking-tight">Privacy</h1>
      <p><strong>Tools marked “runs on your device”</strong> process files inside your browser. The file is never uploaded, and we can’t see it.</p>
      <p><strong>Server tools</strong> delete your files within one hour of finishing, or immediately when you press “Delete now”.</p>
      <p><strong>Chat with PDF</strong> keeps document chunks for at most 24 hours, or until you delete the session. AI runs on our own hardware, never a third-party AI service.</p>
      <p>No ads, no third-party trackers. Logs never contain file names, file content, passwords or prompts.</p>
    </article>
  )
}
