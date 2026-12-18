import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import { mediaUrl } from '../../shared/api'
import type { Experience } from '../../shared/types'
import { experienceIllustration } from './experienceMedia'
import './experience-image.css'

export function ExperienceImage({ experience, featured = false, caption }: { experience: Experience; featured?: boolean; caption?: string }) {
  const [failed, setFailed] = useState<string[]>([])
  const cover = experience.anhBiaPath && !experience.anhBiaPath.startsWith('demo/') ? mediaUrl(experience.anhBiaPath) : undefined
  const fallback = experienceIllustration(experience.slug)
  const photo = cover && !failed.includes(cover) ? cover : fallback && !failed.includes(fallback.src) ? fallback.src : undefined
  const illustration = photo && photo === fallback?.src ? fallback : undefined

  return <figure className={'experience-photo' + (featured ? ' experience-photo-featured' : '')}>
    {photo ? <img src={photo} alt={illustration?.subject ?? experience.ten} loading={featured ? 'eager' : 'lazy'}
      fetchPriority={featured ? 'high' : undefined} decoding="async" onError={() => setFailed(current => [...current, photo])} />
      : <div className="experience-photo-placeholder"><ImageOff size={26} aria-hidden="true" /><span>Chưa có ảnh</span></div>}
    {illustration && <figcaption>
      <a href="/images/nguon-anh.html" target="_blank" rel="noreferrer" aria-label={`Ảnh minh họa: ${illustration.subject}. Xem nguồn ảnh (mở thẻ mới)`}>
        Ảnh minh họa{featured ? ` · ${illustration.subject}` : ''}
      </a>
    </figcaption>}
    {photo && !illustration && photo === cover && caption && <figcaption><span>{caption}</span></figcaption>}
  </figure>
}
