import { mediaUrl } from '../../shared/api'
import type { Experience, Gallery } from '../../shared/types'

const heritagePhotos: Record<string, { src: string; subject: string }> = {
  'doc-kien-truc-pho-co': { src: '/images/di-san/cau-chua.webp', subject: 'Chùa Cầu, Hội An' },
  'demo-hoi-an-nan-gom': { src: '/images/di-san/thanh-ha.webp', subject: 'Con thổi ở làng gốm Thanh Hà' },
  'nan-gom-thanh-ha': { src: '/images/trai-nghiem/thanh-ha-san-pham.webp', subject: 'Sản phẩm gốm Thanh Hà' },
}

export const experienceIllustration = (slug: string) => heritagePhotos[slug]
const usable = (path?: string): path is string => !!path && !path.startsWith('demo/')

export function experienceMedia(experience: Experience, gallery: Gallery[]) {
  const cover = usable(experience.anhBiaPath) ? experience.anhBiaPath : gallery.find(item => usable(item.anhPath))?.anhPath
  const caption = cover ? gallery.find(item => item.anhPath === cover && item.chuThich)?.chuThich : undefined
  const fallback = experienceIllustration(experience.slug)?.src
  const seen = new Set([cover, fallback].filter(usable).map(path => 'image:' + mediaUrl(path)))
  const additional: Gallery[] = []
  for (const { anhPath, videoPath, chuThich } of [{ videoPath: experience.videoPath }, ...gallery]) {
    if (usable(anhPath) && !seen.has('image:' + mediaUrl(anhPath))) {
      seen.add('image:' + mediaUrl(anhPath))
      additional.push({ anhPath, chuThich })
    }
    if (usable(videoPath) && !seen.has('video:' + mediaUrl(videoPath))) {
      seen.add('video:' + mediaUrl(videoPath))
      additional.push({ videoPath, chuThich })
    }
  }
  return { cover, caption, additional }
}
