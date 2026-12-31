import { Images } from 'lucide-react'
import type { Metadata } from 'next'
import { ImageDemo } from '@/components/demos/image-demo'
import { ImageCards } from '@/components/images/image-cards'
import { PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Image tools', description: 'Compress, resize, crop, convert, retouch and cut out pictures in your browser, for free.' }

export default function ImagesPage() {
  return (
    <div data-stock="images" className="space-y-10 pt-8">
      <div className="grid gap-6 lg:grid-cols-2 [&>header]:h-full">
        <PageHeader stock="images" icon={<Images aria-hidden size={30} strokeWidth={1.75} />} title="Image tools" summary="Shrink, crop, retouch and cut out pictures. All but one of these tools work on your device, so your photos stay with you." />
        <ImageDemo />
      </div>
      <ImageCards />
    </div>
  )
}
