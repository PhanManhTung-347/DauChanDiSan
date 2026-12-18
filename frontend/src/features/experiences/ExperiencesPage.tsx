import { useRef } from 'react'
import { ArrowDown, ArrowUpRight, CalendarDays, Clock, Compass, MapPin, Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { qs } from '../../shared/api'
import { money } from '../../shared/format'
import { useResource } from '../../shared/hooks'
import type { Experience, Page } from '../../shared/types'
import { Empty, LoadState } from '../../shared/ui'
import { FavoriteButton } from '../favorites/FavoriteButton'
import { ExperienceImage } from './ExperienceImage'
import './experience-list.css'

function ExperiencePrice({ value }: { value?: number | null }) {
  return <div className="experience-price">
    <strong>{value == null ? 'Liên hệ để biết giá' : value === 0 ? 'Miễn phí' : money(value)}</strong>
    {value != null && value > 0 && <small>/ người</small>}
  </div>
}

function ExperienceFacts({ experience }: { experience: Experience }) {
  return <div className="experience-facts">
    <span><Clock size={16} aria-hidden="true" /> {experience.thoiLuongPhut} phút</span>
    {experience.diaDiemTapTrung && <span><MapPin size={16} aria-hidden="true" /> {experience.diaDiemTapTrung}</span>}
  </div>
}

function ExperienceLink({ experience }: { experience: Experience }) {
  return <Link className="button experience-cta" to={'/trai-nghiem/' + encodeURIComponent(experience.slug)}
    aria-label={`Xem lịch & chi tiết: ${experience.ten}`}>
    <CalendarDays size={16} aria-hidden /> Xem lịch &amp; chi tiết <ArrowUpRight size={16} aria-hidden />
  </Link>
}

function ExperienceCard({ experience }: { experience: Experience }) {
  return <article className="experience-card" data-reveal>
    <div className="experience-card-photo-wrap">
      <ExperienceImage experience={experience} />
      <FavoriteButton loai="TRAI_NGHIEM" id={experience.traiNghiemId} label={experience.ten} className="fav-heart-overlay" />
    </div>
    <div className="experience-card-copy">
      {experience.tenDoiTac && <p className="experience-byline">{experience.tenDoiTac}</p>}
      <h3>{experience.ten}</h3>
      <p className="experience-description">{experience.moTa}</p>
      <ExperienceFacts experience={experience} />
    </div>
    <div className="experience-card-action">
      <ExperiencePrice value={experience.giaMoiNguoi} />
      <ExperienceLink experience={experience} />
    </div>
  </article>
}

export function ExperiencesPage() {
  const [params, setParams] = useSearchParams()
  const heading = useRef<HTMLHeadingElement>(null)
  const query = (params.get('q') ?? '').trim().slice(0, 100)
  const requestedPage = Number(params.get('trang'))
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 5000 ? requestedPage : 1
  const list = useResource<Page<Experience>>('/trai-nghiem' + qs({ q: query, trang: page }))
  const featured = !query && page === 1 ? list.data?.muc[0] : undefined
  const navigate = (nextQuery: string, nextPage: number) => setParams(qs({ q: nextQuery, trang: nextPage > 1 ? nextPage : null }))
  function viewList() {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'start' })
  }

  return <div className="experience-index">
    <header className={'experience-hero' + (featured ? ' has-feature' : '')}>
      <div className="experience-hero-copy">
        <p className="experience-kicker"><Compass size={16} aria-hidden /> GẶP GỠ CỘNG ĐỒNG</p>
        <h1>Trải nghiệm bản địa</h1>
        {featured ? <div className="experience-feature">
          <p className="experience-feature-label">Gợi ý trải nghiệm</p>
          <h2>{featured.ten}</h2>
          <p className="experience-description">{featured.moTa}</p>
          <ExperienceFacts experience={featured} />
          <div className="experience-feature-footer">
            <ExperiencePrice value={featured.giaMoiNguoi} />
            <div className="experience-feature-actions">
              <FavoriteButton loai="TRAI_NGHIEM" id={featured.traiNghiemId} label={featured.ten} variant="pill" />
              <ExperienceLink experience={featured} />
            </div>
          </div>
        </div> : <p className="experience-intro">Chọn một hoạt động và gặp những người gìn giữ di sản.</p>}
      </div>
      {featured && <ExperienceImage experience={featured} featured />}
    </header>

    <section className="experience-directory" aria-labelledby="experience-directory-title">
      <div className="experience-toolbar">
        <div>
          <p className="experience-directory-kicker"><ArrowDown size={14} aria-hidden /> CHỌN HOẠT ĐỘNG</p>
          <h2 ref={heading} tabIndex={-1} id="experience-directory-title">{query ? 'Kết quả tìm kiếm' : 'Tất cả trải nghiệm'}</h2>
          <p className="experience-count" role="status">
            {list.data && <><strong>{list.data.tong}</strong> hoạt động{query && <> cho “{query}”</>}</>}
          </p>
        </div>
        <form key={query} role="search" aria-label="Tìm trải nghiệm" className="experience-search" onSubmit={e => {
          e.preventDefault()
          const nextQuery = String(new FormData(e.currentTarget).get('q') ?? '').trim()
          navigate(nextQuery, 1)
          viewList()
        }}>
          <div className="experience-search-field"><Search size={18} aria-hidden="true" />
            <input aria-label="Tìm theo tên hoặc mô tả" name="q" type="search" maxLength={100} defaultValue={query} placeholder="Tìm hoạt động: gốm, dạo phố…" />
          </div>
          <button className="button primary">Tìm kiếm</button>
          {query && <button className="button quiet experience-clear-search" type="button" onClick={() => { navigate('', 1); viewList() }}>Xóa tìm kiếm</button>}
        </form>
      </div>
      <LoadState {...list} retry={list.reload} />
      {list.data && (list.data.muc.length ? <div className="experience-results">
        {list.data.muc.map(experience => <ExperienceCard key={experience.traiNghiemId} experience={experience} />)}
      </div> : <Empty title={list.data.tong ? 'Trang này không có hoạt động.' : 'Chưa có trải nghiệm phù hợp.'}>
        {query && !list.data.tong && <p>Thử một từ khóa khác hoặc xóa ô tìm kiếm để xem tất cả.</p>}
        {page > 1 && <button className="button outline" type="button" onClick={() => navigate(query, 1)}>Về trang đầu</button>}
      </Empty>)}
      {list.data && (page > 1 || list.data.tong > list.data.kichThuoc) && <nav className="pager" aria-label="Trang kết quả trải nghiệm">
        <button className="button outline" disabled={page === 1} onClick={() => { navigate(query, page - 1); viewList() }}>Trang trước</button><span>Trang {page}</span>
        <button className="button outline" disabled={page >= 5000 || page * list.data.kichThuoc >= list.data.tong} onClick={() => { navigate(query, page + 1); viewList() }}>Trang sau</button>
      </nav>}
    </section>
  </div>
}
