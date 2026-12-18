import { useResource } from '../../shared/hooks'
import type { Heritage, HeritageDetail, Page } from '../../shared/types'
import { Cover } from '../../shared/ui'
import { missionKind, type Mission } from './missionData'

const compass = '/images/theme/la-ban.svg'

export function MissionImage({ mission, catalog }: { mission: Mission; catalog?: Page<Heritage> }) {
  const { slugBaiDoc, diSanId } = mission
  const matches = (place: Heritage) => slugBaiDoc ? place.slug === slugBaiDoc : diSanId != null && place.diSanId === diSanId
  const listed = catalog?.muc.find(matches)

  // The shared first page usually contains every cover. Only look beyond it for a missing link.
  const needsLookup = !listed && catalog != null && catalog.tong > catalog.muc.length
  const detail = useResource<HeritageDetail>(needsLookup && slugBaiDoc ? `/di-san/${encodeURIComponent(slugBaiDoc)}` : null)
  const filtered = useResource<Page<Heritage>>(needsLookup && !slugBaiDoc && diSanId != null ? `/di-san?diSanId=${diSanId}&kichThuoc=1` : null)
  const fromSlug = detail.data?.diSan
  const place = listed ?? (fromSlug && matches(fromSlug) ? fromSlug : filtered.data?.muc.find(matches))

  const slug = place?.slug ?? slugBaiDoc ?? ''
  let path = place?.anhBiaPath ?? (slug === 'my-home-demo-thanh-khe' ? compass : undefined)
  let caption = slug === 'my-home-demo-thanh-khe' ? 'My Home [DEMO] · Điểm xuất phát minh họa'
    : place?.ten ?? (slugBaiDoc ? 'Câu chuyện di sản' : 'Di sản liên quan')
  if (!slugBaiDoc && diSanId == null) {
    if (missionKind(mission) === 'checkin') {
      path = '/images/di-san/my-son-bcd.webp'
      caption = 'Mỹ Sơn · Ảnh minh họa, không phải điểm bắt buộc'
    } else {
      path = compass
      caption = 'Thử thách kiến thức di sản'
    }
  }
  return <><Cover slug={slug} path={path} alt=""/><span className="mission-image-caption">{caption}</span></>
}
