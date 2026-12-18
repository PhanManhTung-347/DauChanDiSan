import { ArrowLeft, ArrowDown, CalendarDays, Clock, Compass, Images, Mail, MapPin, Phone, Store, Ticket } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import type { Experience, Gallery } from '../../shared/types'
import { LoadState, MediaGallery } from '../../shared/ui'
import { useResource } from '../../shared/hooks'
import { money } from '../../shared/format'
import { useSession } from '../accounts/session'
import { FavoriteButton } from '../favorites/FavoriteButton'
import { CommunityLinks } from '../missions/CommunityLinks'
import { ExperienceBooking } from './ExperienceBooking'
import { ExperienceImage } from './ExperienceImage'
import { experienceMedia } from './experienceMedia'
import { ExperienceReviews } from './ExperienceReviews'
import type { PublicSlot } from './bookingModel'
import './experiences.css'
import './experience-detail.css'

type ExperienceDetail = { traiNghiem: Experience & { dienThoai?: string; email?: string }; lich: PublicSlot[]; media: Gallery[] }

export function ExperiencePage() {
  const { slug } = useParams()
  const { profile, loading } = useSession()
  const detail = useResource<ExperienceDetail>(slug ? '/trai-nghiem/' + encodeURIComponent(slug) : null)
  const x = detail.data?.traiNghiem
  const photos = x && detail.data ? experienceMedia(x, detail.data.media) : null
  const contactEmail = x?.email && !x.email.endsWith('@example.test') ? x.email : undefined
  const key = `${x?.traiNghiemId}:${profile?.nguoiDungId ?? 'guest'}`

  return <div className="experience-detail-page">
    <Link className="experience-detail-back" to="/trai-nghiem"><ArrowLeft size={16} aria-hidden="true" /> Tất cả trải nghiệm</Link>
    <LoadState {...detail} retry={detail.reload} />
    {x && detail.data && photos && <>
      <header className="experience-detail-header">
        <div className="experience-detail-heading">
          <p className="experience-detail-kicker"><Compass size={16} aria-hidden="true" /> TRẢI NGHIỆM BẢN ĐỊA</p>
          <h1>{x.ten}</h1>
          {x.tenDoiTac && <p className="experience-detail-partner"><Store size={17} aria-hidden="true" /> {x.tenDoiTac}</p>}
        </div>
        <div className="experience-detail-header-actions">
          <FavoriteButton loai="TRAI_NGHIEM" id={x.traiNghiemId} label={x.ten} variant="pill" className="experience-detail-fav" />
          <a href="#lich-trai-nghiem" className="button experience-detail-jump" onClick={() => document.getElementById('lich-trai-nghiem')?.focus({ preventScroll: true })}>
            <CalendarDays size={17} aria-hidden="true" /> Xem lịch <ArrowDown size={15} aria-hidden="true" />
          </a>
        </div>
      </header>
      <div className="experience-detail-grid">
        <div className="experience-detail-lead">
          <ExperienceImage key={x.traiNghiemId} experience={{ ...x, anhBiaPath: photos.cover }} caption={photos.caption} featured />
          <dl className="experience-detail-facts" aria-label="Thông tin nhanh">
            <div><dt><Clock size={17} aria-hidden="true" /> Thời lượng</dt><dd>{x.thoiLuongPhut} phút</dd></div>
            <div><dt><Ticket size={17} aria-hidden="true" /> Giá tham gia</dt><dd>{x.giaMoiNguoi == null ? 'Liên hệ để biết giá' : x.giaMoiNguoi === 0 ? 'Miễn phí' : <>{money(x.giaMoiNguoi)} <small>/ người</small></>}</dd></div>
            <div><dt><MapPin size={17} aria-hidden="true" /> Điểm tập trung</dt><dd>{x.diaDiemTapTrung || 'Liên hệ đối tác'}</dd></div>
          </dl>
        </div>
        <div className="experience-detail-booking">
          <ExperienceBooking key={key} experience={x} slots={detail.data.lich} reload={detail.reload} />
        </div>
        <div className="experience-detail-information">
          <CommunityLinks page="experience" experience={x} />
          <section className="surface experience-detail-story" aria-labelledby="experience-story-title">
            <p className="experience-detail-kicker">GIỚI THIỆU</p>
            <h2 id="experience-story-title">Về hoạt động</h2>
            <p className="prose exp-note">{x.moTa}</p>
            {(x.dienThoai || contactEmail) && <div className="experience-detail-contact"><h3>Liên hệ đối tác</h3>
              <div>
                {x.dienThoai && <a href={'tel:' + x.dienThoai}><Phone size={16} aria-hidden="true" /> {x.dienThoai}</a>}
                {contactEmail && <a href={'mailto:' + contactEmail}><Mail size={16} aria-hidden="true" /> {contactEmail}</a>}
              </div>
            </div>}
          </section>
          {photos.additional.length > 0 && <section className="surface experience-detail-gallery" aria-labelledby="experience-gallery-title">
            <p className="experience-detail-kicker"><Images size={15} aria-hidden="true" /> TƯ LIỆU</p>
            <h2 id="experience-gallery-title">Ảnh và video</h2>
            <MediaGallery title={x.ten} items={photos.additional} />
          </section>}
        </div>
      </div>
      <ExperienceReviews key={key} id={x.traiNghiemId} slug={x.slug} member={!!profile} sessionLoading={loading} />
    </>}
  </div>
}
