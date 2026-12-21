'use client'

import Link from 'next/link'
import { useT } from '@/i18n'
import { toolHref } from '@/lib/tools'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'
import { PiiFinder } from './pii-finder'
import { PrivacyBadge } from './privacy-badge'

export function PiiWorkspace() {
  const { t: tr } = useT()
  const { files, setFiles } = useFiles()
  const file = files.find((f) => /\.pdf$/i.test(f.name))
  return (
    <div className="max-w-3xl space-y-4">
      <DropZone onFiles={setFiles} accept=".pdf" multiple={false} compact={Boolean(file)} />
      {file && (
        <>
          <p className="truncate">{file.name}</p>
          <PiiFinder key={`${file.name}-${file.lastModified}`} file={file} />
          <Link href={toolHref('redact')} className="inline-block rounded-full border border-rule px-4 py-2 text-sm hover:border-ink-2">
            {tr('Open in Redact to remove it')}
          </Link>
        </>
      )}
      <PrivacyBadge local />
    </div>
  )
}
