'use client'

import { Monitor, Server } from 'lucide-react'
import { useT } from '@/i18n'

/** Always tell users where their file goes (docs/07 §1.4). */
export function PrivacyBadge({ local, chat }: { local: boolean; chat?: boolean }) {
  const { t } = useT()
  const Icon = local ? Monitor : Server
  return (
    <p className="flex items-center gap-2 text-xs text-ink-2">
      <Icon aria-hidden size={14} />
      {local ? t('Runs on your device. Files never leave your browser.') : chat ? t('The document’s text is on our server while you chat, and deleted when you leave or after a day.') : t('Processed on our server, deleted within 1 hour.')}
    </p>
  )
}
