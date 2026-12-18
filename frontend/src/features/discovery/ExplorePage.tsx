import { useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Compass, LocateFixed, MapPin, Search, Ticket } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, qs } from '../../shared/api'
import type { Catalog, Heritage, Page } from '../../shared/types'
import { useAction, useResource } from '../../shared/hooks'
import { Cover, Empty, Feedback, LoadState } from '../../shared/ui'
import { FavoriteButton } from '../favorites/FavoriteButton'
import { position } from '../checkins/position'
import './explore.css'

const pageSize = 9
const radiusKm = 50
const featureSlug = 'thanh-dia-my-son'
type ExplorePlace = Pick<Heritage, 'diSanId' | 'slug' | 'ten' | 'tinhThanh' | 'anhBiaPath' | 'khoangCachM'> & Partial<Pick<Heritage, 'tomTat' | 'loaiDiSan'>>

function distanceLabel(distance: number) {
  return distance < 1000 ? `${Math.round(distance)} m` : `${(distance / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`
}

function ExploreCard({ place, nearby, from }: { place: ExplorePlace; nearby: boolean; from: string }) {
  const url = '/di-san/' + encodeURIComponent(place.slug)
  const distance = nearby ? place.khoangCachM : undefined
  return <article className="journey-result-card explore-card" data-reveal>
    <FavoriteButton loai="DI_SAN" id={place.diSanId} label={place.ten} className="fav-heart-overlay" />
    <Link to={url} state={{ fromExplore: from }} className="place-card" aria-labelledby={`explore-place-${place.diSanId}`}>
      <div className="place-cover explore-card-cover">
        <Cover slug={place.slug} path={place.anhBiaPath} alt="" />
        {place.loaiDiSan && <span className="explore-card-tag">{place.loaiDiSan}</span>}
      </div>
      <div className="explore-card-body">
        <div className="explore-card-meta"><span><MapPin size={15} aria-hidden /> {place.tinhThanh}</span>
          {distance != null && <span className="badge"><LocateFixed size={14} aria-hidden /> Cách bạn {distanceLabel(distance)}</span>}
        </div>
        <h3 id={`explore-place-${place.diSanId}`}>{place.ten}</h3>
        {place.tomTat && <p>{place.tomTat}</p>}
        <span className="explore-card-read"><BookOpen size={15} aria-hidden /> Đọc câu chuyện <ArrowRight size={16} aria-hidden /></span>
      </div>
    </Link>
    <Link className="journey-result-action explore-card-experiences" state={{ fromExplore: from }} to={url + '#trai-nghiem'}
      aria-label={'Xem mục trải nghiệm tại ' + place.ten}>
      <Ticket size={16} aria-hidden /> Trải nghiệm tại đây <ArrowUpRight size={15} aria-hidden />
    </Link>
  </article>
}

export function ExplorePage() {
  const [params, setParams] = useSearchParams()
  const searchInput = useRef<HTMLInputElement>(null)
  const q = (params.get('q') ?? '').trim().slice(0, 100)
  const positive = (key: string, max = 2147483647) => {
    const value = Number(params.get(key))
    return Number.isInteger(value) && value >= 1 && value <= max ? value : undefined
  }
  const city = positive('tinhThanhId')
  const type = positive('loaiDiSanId')
  const page = positive('trang', 5000) ?? 1
  const [nearbyResult, setNearby] = useState<{ key: string; places: ExplorePlace[] } | null>(null)
  const filterKey = params.toString()
  const nearby = nearbyResult?.key === filterKey ? nearbyResult.places : null
  const catalog = useResource<Catalog>('/di-san/danh-muc')
  const list = useResource<Page<Heritage>>('/di-san' + qs({ q, tinhThanhId: city, loaiDiSanId: type, trang: page, kichThuoc: pageSize }))
  const action = useAction()
  const places = nearby ?? list.data?.muc
  const featured = !nearby && !q && !city && !type && page === 1 ? list.data?.muc.find(place => place.slug === featureSlug) : undefined
  const backTo = '/kham-pha' + (filterKey ? '?' + filterKey : '')
  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.tong / list.data.kichThuoc)) : 1
  const title = nearby ? 'Di sản gần bạn' : q || city || type ? 'Kết quả khám phá' : 'Danh mục di sản'
  const cityName = catalog.data?.tinhThanh.find(item => item.tinhThanhId === city)?.ten
  const typeName = catalog.data?.loaiDiSan.find(item => item.loaiDiSanId === type)?.ten
  const selected = [q && `“${q}”`, cityName, typeName].filter(Boolean)

  function update(nextQuery: string, nextCity?: number, nextType?: number, nextPage?: number) {
    setNearby(null)
    setParams(qs({ q: nextQuery, tinhThanhId: nextCity, loaiDiSanId: nextType, trang: nextPage && nextPage > 1 ? nextPage : undefined }))
  }
  function goToFilters() {
    searchInput.current?.focus({ preventScroll: true })
    searchInput.current?.scrollIntoView({ block: 'start' })
  }

  return <div className="explore-page">
    <header className={'explore-hero' + (featured ? ' explore-hero-featured' : '')}>
      <div className="explore-hero-copy">
        <p className="explore-kicker"><Compass size={17} aria-hidden /> THƯ MỤC DI SẢN</p>
        <h1>Khám phá di sản</h1>
        <p>Từ phố cổ đến làng nghề, tìm một nơi để ghé thăm và đọc câu chuyện của nơi ấy.</p>
        <div className="explore-hero-actions">
          <button type="button" className="button explore-hero-button" onClick={goToFilters}>Tìm điểm đến <ArrowDown size={16} aria-hidden /></button>
          <Link className="explore-hero-link" to="/trai-nghiem"><Ticket size={16} aria-hidden /> Tìm trải nghiệm</Link>
        </div>
      </div>
      {featured && <figure className="explore-feature">
        <img src="/images/di-san/my-son-bcd.webp" alt="Cụm tháp B–C–D tại Thánh địa Mỹ Sơn" fetchPriority="high" />
        <FavoriteButton loai="DI_SAN" id={featured.diSanId} label={featured.ten} className="fav-heart-overlay fav-heart-left" />
        <figcaption className="explore-feature-caption">
          <div><p><MapPin size={14} aria-hidden /> {featured.tinhThanh} · Gợi ý ghé thăm</p><h2>{featured.ten}</h2></div>
          <Link className="explore-feature-link" to={'/di-san/' + featured.slug} state={{ fromExplore: backTo }} aria-label={'Khám phá ' + featured.ten}><ArrowRight size={21} aria-hidden /></Link>
        </figcaption>
        <a className="explore-photo-credit" href="/images/nguon-anh.html" target="_blank" rel="noreferrer" aria-label="Nguồn ảnh Mỹ Sơn (mở thẻ mới)">Nguồn ảnh</a>
      </figure>}
    </header>

    <section className="explore-search-panel" aria-labelledby="explore-filter-title">
      <h2 id="explore-filter-title"><Search size={17} aria-hidden /> Tìm điểm đến</h2>
      <form key={filterKey} role="search" aria-label="Tìm di sản" className="explore-filters" onSubmit={e => {
        e.preventDefault()
        const fields = new FormData(e.currentTarget)
        update(String(fields.get('q') ?? '').trim(), Number(fields.get('province')) || undefined, Number(fields.get('type')) || undefined)
      }}>
        <label>Tìm di sản<span className="explore-search-field"><Search size={17} aria-hidden="true" /><input ref={searchInput} name="q" type="search" maxLength={100} defaultValue={q} placeholder="Hội An, Mỹ Sơn…" /></span></label>
        <label>Tỉnh, thành<select key={String(!!catalog.data)} name="province" defaultValue={city ?? ''}><option value="">Tất cả</option>{catalog.data?.tinhThanh.map(p => <option key={p.tinhThanhId} value={p.tinhThanhId}>{p.ten}</option>)}</select></label>
        <label>Loại di sản<select key={String(!!catalog.data)} name="type" defaultValue={type ?? ''}><option value="">Tất cả</option>{catalog.data?.loaiDiSan.map(p => <option key={p.loaiDiSanId} value={p.loaiDiSanId}>{p.ten}</option>)}</select></label>
        <button className="button primary"><Search size={16} aria-hidden="true" /> Tìm kiếm</button>
        <button type="button" className="button outline explore-nearby" disabled={action.busy} onClick={() => void action.run(async () => {
          const coordinates = await position()
          const places = await api<ExplorePlace[]>('/di-san/gan' + qs({ viDo: coordinates.latitude, kinhDo: coordinates.longitude, banKinhM: radiusKm * 1000 }))
          setNearby({ key: filterKey, places })
        }, '')}><LocateFixed size={16} aria-hidden="true" /> {action.busy ? 'Đang tìm…' : 'Gần tôi'}</button>
      </form>
      {catalog.error && <LoadState error={catalog.error} retry={catalog.reload} />}
      {catalog.data?.tinhThanh.length ? <nav className="explore-city-links" aria-label="Khám phá theo tỉnh, thành"><span>Gợi ý theo địa phương</span>
        {catalog.data.tinhThanh.map(item => <Link key={item.tinhThanhId} className={!nearby && city === item.tinhThanhId ? 'is-active' : undefined}
          aria-current={!nearby && city === item.tinhThanhId ? 'true' : undefined} onClick={() => setNearby(null)}
          to={'/kham-pha' + qs({ q, tinhThanhId: item.tinhThanhId, loaiDiSanId: type })}>{item.ten}</Link>)}
      </nav> : null}
      <Feedback error={action.error} />
    </section>

    <section className="explore-directory" aria-labelledby="explore-results-title">
      <header className="explore-directory-header">
        <div><p className="explore-kicker"><MapPin size={15} aria-hidden /> ĐIỂM ĐẾN</p><h2 id="explore-results-title">{title}</h2></div>
        <div className="explore-directory-actions">
          <span className="explore-result-count" role="status">{nearby ? `${nearby.length} địa điểm trong ${radiusKm} km` : list.data && `${list.data.tong} địa điểm`}</span>
          {nearby ? <button type="button" className="button quiet" onClick={() => setNearby(null)}>Về danh mục</button>
            : (q || city || type) && <Link to="/kham-pha" className="button quiet">Xóa bộ lọc</Link>}
        </div>
      </header>
      {!nearby && selected.length > 0 && <p className="explore-filter-summary">Đang lọc: {selected.join(' · ')}</p>}
      {!nearby && <LoadState {...list} retry={list.reload} />}
      <div className="explore-cards">
        {places?.map(place => <ExploreCard key={place.diSanId} place={place} nearby={!!nearby} from={backTo} />)}
      </div>
      {places?.length === 0 && <Empty title={nearby ? `Không có di sản trong phạm vi ${radiusKm} km.` : 'Chưa tìm thấy di sản phù hợp.'}>
        <p>{nearby ? 'Bạn có thể quay về danh mục để xem các điểm đến khác.' : 'Hãy thử tên khác hoặc mở rộng bộ lọc.'}</p>
      </Empty>}
      {!nearby && list.data && (totalPages > 1 || page > 1) && <nav className="pager" aria-label="Trang kết quả di sản">
        <button className="button outline" disabled={page === 1} onClick={() => update(q, city, type, Math.min(totalPages, page - 1))}>Trang trước</button>
        <span>Trang {page} / {totalPages}</span>
        <button className="button outline" disabled={page >= totalPages || page >= 5000} onClick={() => update(q, city, type, page + 1)}>Trang sau</button>
      </nav>}
    </section>
  </div>
}
