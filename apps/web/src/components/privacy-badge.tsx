import { Monitor, Server } from 'lucide-react'
import type { ToolDef } from '@/lib/tools'

/** Always tell users where their file goes (docs/07 §1.4). */
export function PrivacyBadge({ tool }: { tool: ToolDef }) {
  const local = tool.runtime === 'client'
  const Icon = local ? Monitor : Server
  return (
    <p className="flex items-center gap-2 text-xs text-ink-2">
      <Icon aria-hidden size={14} />
      {local ? 'Runs on your device. Files never leave your browser.' : 'Processed on our server, deleted within 1 hour.'}
    </p>
  )
}
