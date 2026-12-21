import { T } from '@/i18n'
import { ComingSoon } from '@/components/coming-soon'

export default function NotFound() {
  return (
    <ComingSoon title="Page not found">
      <p><T>This page doesn’t exist. Every tool is listed on the desk.</T></p>
    </ComingSoon>
  )
}
