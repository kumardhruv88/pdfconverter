import type { Metadata } from 'next'
import { T } from '@/i18n'
import { Compare } from '@/components/images/compare'
import { ImageHero } from '@/components/images/hero'
import { ImageCards } from '@/components/images/image-cards'
import { ImageStory } from '@/components/images/story'

export const metadata: Metadata = { title: 'Image tools', description: 'Compress, resize, crop, convert, retouch and cut out pictures in your browser, for free.' }

export default function ImagesPage() {
  return (
    <div data-stock="images" className="space-y-20 pt-6">
      <ImageHero />
      <ImageStory />
      <Compare />
      <section className="space-y-8">
        <h2 className="font-display text-3xl leading-none sm:text-5xl"><T>Every image tool</T></h2>
        <ImageCards />
      </section>
    </div>
  )
}
