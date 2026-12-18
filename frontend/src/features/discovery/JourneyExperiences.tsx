import { useState } from 'react'
import { ArrowRight, Clock, Ticket } from 'lucide-react'
import { Link } from 'react-router-dom'
import { qs } from '../../shared/api'
import { money } from '../../shared/format'
import { useResource } from '../../shared/hooks'
import type { Experience, Page } from '../../shared/types'
import { Empty, LoadState } from '../../shared/ui'
import { ExperienceImage } from '../experiences/ExperienceImage'
import { FavoriteButton } from '../favorites/FavoriteButton'
import './discovery-journey.css'

export function JourneyExperiences({ place }: { place?: { diSanId: number; ten: string } }) {
  const [page, setPage] = useState(1)
  const list = useResource<Page<Experience>>('/trai-nghiem' + qs({ diSanId: place?.diSanId, trang: page }))
  const rows = place ? list.data?.muc : list.data?.muc.slice(0, 3)
  return <section id="trai-nghiem" className={place ? 'surface article-section journey-experiences' : 'home-section journey-experiences'} aria-labelledby="journey-experience-title">
    <div className="section-heading" data-reveal={place ? undefined : true}><div><p className="eyebrow">{place && <Ticket size={16} />} TRẢI NGHIỆM BẢN ĐỊA</p>
      <h2 id="journey-experience-title">{place ? 'Hoạt động tại ' + place.ten : <>Cùng người <em>địa phương</em></>}</h2>
      {place && <p>Chọn hoạt động để xem lịch, điểm hẹn và gửi yêu cầu tham gia.</p>}</div>
      {!place && <Link to="/trai-nghiem" className="text-link">Tất cả trải nghiệm <ArrowRight size={16} /></Link>}
    </div>
    <LoadState {...list} retry={list.reload} />
    {rows?.length === 0 && <Empty title={place ? 'Di sản này chưa có trải nghiệm công khai.' : 'Chưa có trải nghiệm công khai.'}>
      {place && <Link to="/trai-nghiem" className="text-link">Khám phá hoạt động ở nơi khác <ArrowRight size={15} /></Link>}</Empty>}
    {!!rows?.length && <div className={place ? 'journey-local-list' : 'cards three journey-featured'}>{rows.map(x =>
      <div key={x.traiNghiemId} className="fav-card-host">
        <Link className={place ? 'journey-local-row' : 'place-card'} to={'/trai-nghiem/' + encodeURIComponent(x.slug)}>
          <div className="place-cover"><ExperienceImage experience={x} /></div>
          <div className="place-body"><small className="place-location">{x.tenDoiTac}</small><h3>{x.ten}</h3>
            <span className="journey-cost"><Clock size={14} /> {x.thoiLuongPhut} phút <span aria-hidden="true">·</span> {x.giaMoiNguoi == null ? 'Liên hệ về giá' : money(x.giaMoiNguoi) + (x.giaMoiNguoi > 0 ? ' / người' : '')}</span>
            <span className="place-link">Xem lịch và đặt chỗ <ArrowRight size={15} /></span>
          </div>
        </Link>
        <FavoriteButton loai="TRAI_NGHIEM" id={x.traiNghiemId} label={x.ten} className="fav-heart-overlay" />
      </div>)}</div>}
    {place && list.data && list.data.tong > list.data.kichThuoc && <div className="pager">
      <button type="button" className="button outline" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Trang trước</button>
      <span>Trang {page} / {Math.ceil(list.data.tong / list.data.kichThuoc)}</span>
      <button type="button" className="button outline" disabled={page * list.data.kichThuoc >= list.data.tong} onClick={() => setPage(p => p + 1)}>Trang sau</button>
    </div>}
  </section>
}
