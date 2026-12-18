import { useEffect } from 'react'
import { ArrowRight, BookOpen, Camera, Compass, MapPin, Ticket } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import type { Heritage, HeritageDetail } from '../../shared/types'
import { Cover, Empty, LoadState, MediaGallery, PageTitle, PlaceCard } from '../../shared/ui'
import { useResource } from '../../shared/hooks'
import { useSession } from '../accounts/session'
import { OptionalQuiz, StoryText, VisitorReviews } from './HeritageReading'

import { JourneyExperiences } from './JourneyExperiences'
import { FavoriteToggle } from './FavoriteToggle'
import { money } from '../../shared/format'

export function HeritagePage() {
  const { slug } = useParams()
  const { profile } = useSession()
  const detail = useResource<HeritageDetail & { diSan: { giaVeThamKhao?: number | null; thoiLuongPhut?: number | null } }>(slug ? '/di-san/' + encodeURIComponent(slug) : null)
  const place = detail.data?.diSan
  const { hash, state } = useLocation()
  const backTo = typeof state?.fromExplore === 'string' && /^\/kham-pha(?:\?|$)/.test(state.fromExplore) ? state.fromExplore : '/kham-pha'
  useEffect(() => { if (place && hash) document.getElementById(hash.slice(1))?.scrollIntoView() }, [place, hash])
  const media = [...(detail.data?.media ?? []), { anhPath: undefined, videoPath: place?.videoPath }]
    .filter(x => !!(x.anhPath ?? x.videoPath) && !(x.anhPath ?? x.videoPath)?.startsWith('demo/'))
  if (!place) return <><PageTitle eyebrow="TƯ LIỆU ĐỊA ĐIỂM" title="Chi tiết di sản" /><LoadState {...detail} retry={detail.reload} /></>
  const coordinates = `${place.viDo},${place.kinhDo}`
  return <>
    <Link className="back-link" to={backTo}>← Trở về khám phá</Link>
    <div className="detail-hero"><Cover slug={place.slug} path={place.anhBiaPath} alt={place.ten} />
      <div><p className="eyebrow">{place.loaiDiSan} · {place.tinhThanh}</p><h1>{place.ten}</h1><p>{place.tomTat}</p>
        <a className="button gold journey-hero-cta" href="#trai-nghiem"><Ticket size={17} /> Xem trải nghiệm tại đây</a></div></div>
    <nav className="reading-nav journey-reading-nav" aria-label="Mục lục di sản"><a href="#cau-chuyen">Câu chuyện</a>
      <a href="#trai-nghiem">Trải nghiệm</a>{!!media.length && <a href="#thu-vien">Ảnh và video</a>}<a href="#tu-lieu">Tư liệu</a><a href="#danh-gia">Đánh giá</a></nav>
    <div className="detail-columns editorial-columns"><div className="article-stack">
      <section className="surface article-section" id="cau-chuyen"><p className="eyebrow">HỒ SƠ DI SẢN</p>
        <h2>Câu chuyện địa điểm</h2><StoryText text={place.noiDung || place.tomTat} /></section>
      <JourneyExperiences key={place.diSanId} place={place} />
      {!!media.length && <section className="surface article-section" id="thu-vien"><h2>Ảnh và video</h2><MediaGallery title={place.ten} items={media} /></section>}
      <section className="surface article-section" id="tu-lieu"><h2>Tư liệu và nguồn tham khảo</h2>
        {!detail.data?.tuLieu.length && <p>Tư liệu sẽ xuất hiện sau khi được duyệt.</p>}
        {detail.data?.tuLieu.map(item => <article key={item.tuLieuId} className="record"><small>{item.nguon}</small><h3>{item.tieuDe}</h3><p>{item.trichYeu}</p>
          {item.urlNguon && /^https?:\/\//i.test(item.urlNguon) && <a href={item.urlNguon} target="_blank" rel="noreferrer" className="text-link">Đọc nguồn <ArrowRight size={14} /></a>}</article>)}
      </section>
      <VisitorReviews key={'review-' + place.diSanId + '-' + (profile?.nguoiDungId ?? 'guest')} id={place.diSanId} slug={place.slug} />
      <OptionalQuiz key={'quiz-' + place.diSanId} id={place.diSanId} slug={place.slug} />
    </div><aside className="surface side-info visit-info"><h2>Thông tin tham quan</h2>
      <dl className="journey-visit-facts"><div><dt>Vé tham khảo</dt><dd>{place.giaVeThamKhao == null ? 'Chưa có giá' : money(place.giaVeThamKhao)}</dd></div>
        {place.thoiLuongPhut != null && <div><dt>Thời gian ghé thăm</dt><dd>{place.thoiLuongPhut} phút</dd></div>}</dl>
      <p><MapPin size={17} /> {place.diaChi}</p>
      <a className="text-link" href={'https://www.openstreetmap.org/?mlat=' + place.viDo + '&mlon=' + place.kinhDo + '#map=16/' + coordinates.replace(',', '/')} target="_blank" rel="noreferrer">Xem vị trí <ArrowRight size={15} /></a>
      {!!detail.data?.gioThamQuan.length && <ul>{detail.data.gioThamQuan.map(x => <li key={x.gioThamQuanId}>{x.thuTrongTuan === 7 ? 'Chủ nhật' : 'Thứ ' + (x.thuTrongTuan + 1)} · {x.gioMo.slice(0, 5)}–{x.gioDong.slice(0, 5)}</li>)}</ul>}
      <div className="form-stack">
        <Link className="button primary" to={`/check-in?diSanId=${place.diSanId}`}><Camera size={17} /> Check-in</Link>
        <Link className="button outline" to={`/hanh-trinh?diSanId=${place.diSanId}`}><Compass size={17} /> Thêm vào hành trình</Link>
        <Link className="button outline" to={`/dong-gop?diSanId=${place.diSanId}`}><BookOpen size={17} /> Bổ sung tư liệu</Link>
        {profile && <FavoriteToggle key={`${profile.nguoiDungId}-${place.diSanId}`} id={place.diSanId}/>}
      </div>
    </aside></div>
  </>
}

export function FavoritesPage() {
  const list = useResource<Heritage[]>('/di-san/yeu-thich/toi')
  return <><PageTitle eyebrow="DẤU TRANG CỦA TÔI" title="Di sản đã lưu" /><LoadState {...list} retry={list.reload} />
    <div className="cards three">{list.data?.map(place => <PlaceCard key={place.diSanId} {...place} />)}</div>
    {list.data?.length === 0 && <Empty title="Bạn chưa lưu địa điểm nào."><Link to="/kham-pha">Khám phá danh mục</Link></Empty>}</>
}
