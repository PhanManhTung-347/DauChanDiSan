import { useEffect, useState } from 'react'
import { ArrowRight, ArrowUpRight, BedDouble, BookOpen, ChevronLeft, ChevronRight, Compass, Landmark, MapPin, Pause, Play, ScrollText, Search, Ticket } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useSession } from '../accounts/session'
import { mediaUrl, qs } from '../../shared/api'
import { Empty, LoadState, PlaceCard } from '../../shared/ui'
import { JourneyExperiences } from './JourneyExperiences'
import { CommunityLinks } from '../missions/CommunityLinks'
import { useResource } from '../../shared/hooks'
import type { Heritage, Page } from '../../shared/types'
import { HeritageOrnaments } from './HeritageOrnaments'
import './home-editorial.css'

const slides = [
  { slug: 'pho-co-hoi-an', image: '/images/di-san/cau-chua.webp', label: 'Chùa Cầu · Hội An', region: 'Phố cổ Hội An' },
  { slug: 'thanh-dia-my-son', image: '/images/di-san/my-son-bcd.webp', label: 'Thánh địa Mỹ Sơn', region: 'Dấu ấn Chăm Pa' },
  { slug: 'dai-noi-hue', image: '/images/di-san/hue.webp', label: 'Đại Nội · Huế', region: 'Miền cố đô' },
]
type Recommendation = Pick<Heritage, 'slug' | 'ten' | 'anhBiaPath'> & { lyDo?: string }

function HeritageCarousel({ places }: { places?: Heritage[] }) {
  const [slide, setSlide] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const reduce = () => { if (preference.matches) setPaused(true) }
    preference.addEventListener('change', reduce)
    return () => preference.removeEventListener('change', reduce)
  }, [])
  const [hovered, setHovered] = useState(false)
  const stopped = paused || hovered
  const active = slides[slide]
  const activePlace = places?.find(x => x.slug === active.slug)
  const videoPath = activePlace?.videoPath
  useEffect(() => {
    if (stopped) return
    const timer = window.setInterval(() => setSlide(index => (index + 1) % slides.length), 7500)
    return () => window.clearInterval(timer)
  }, [stopped])
  function step(delta: number) { setSlide((slide + slides.length + delta) % slides.length); setPaused(true) }

  return <section className="postcard" data-paused={paused} aria-label="Những miền di sản" aria-roledescription="băng chuyền"
    onPointerEnter={e => { if (e.pointerType === 'mouse') setHovered(true) }} onPointerLeave={() => setHovered(false)}
    onFocusCapture={e => { if (e.target.matches(':focus-visible')) setPaused(true) }}>
    <HeritageOrnaments />
    <div className="postcard-arch" aria-hidden="true">
      {slides.map((item, i) => <img key={item.slug} src={item.image} alt="" className={i === slide ? 'active' : ''} fetchPriority={i === 0 ? 'high' : 'auto'} />)}
      {videoPath && !videoPath.startsWith('demo/') && !stopped && <video muted autoPlay loop playsInline poster={active.image} src={mediaUrl(videoPath)} />}
    </div>
    <div className="postcard-stamp" aria-hidden="true"><Compass size={36} strokeWidth={1.2}/>
      <svg viewBox="0 0 100 100"><defs><path id="seal-arc" d="M 50,50 m -35,0 a 35,35 0 1,1 70,0 a 35,35 0 1,1 -70,0"/></defs>
        <text><textPath href="#seal-arc" textLength="218">DẤU CHÂN DI SẢN · VIỆT NAM · </textPath></text></svg>
    </div>
    <div className="postcard-caption" aria-live={paused ? 'polite' : 'off'}>
      {activePlace ? <Link key={active.slug} to={'/di-san/' + active.slug}><MapPin size={17}/>{active.label}<ArrowUpRight size={17}/></Link> : <span>{active.label}</span>}
      <small>{active.region}</small>
    </div>
    <div className="postcard-controls">
      <button aria-label="Ảnh trước" onClick={() => step(-1)}><ChevronLeft size={18} /></button>
      <span aria-label={`Ảnh ${slide + 1} trên ${slides.length}`}>0{slide + 1} <i><b style={{width: `${(slide + 1) * 100 / slides.length}%`}} /></i> 0{slides.length}</span>
      <button aria-label="Ảnh tiếp theo" onClick={() => step(1)}><ChevronRight size={18} /></button>
      <button aria-label={paused ? 'Chạy ảnh tự động' : 'Dừng ảnh tự động'} onClick={() => { setHovered(false); setPaused(p => !p) }}>
        {paused ? <Play size={14} /> : <Pause size={14} />}
      </button>
    </div>
  </section>
}

export function HomePage() {
  const { profile } = useSession()
  const navigate = useNavigate()
  const catalog = useResource<Page<Heritage>>('/di-san?kichThuoc=30')
  const recommended = useResource<{ muc: Recommendation[]; phuongPhap: string }>(profile?.choPhepCaNhanHoa ? '/goi-y?gioiHan=3' : null)
  const suggestions = recommended.data?.muc.filter(item => item.slug !== 'my-home-demo-thanh-khe') ?? []
  const catalogPlaces = (catalog.data?.muc ?? []).filter(item => item.slug !== 'my-home-demo-thanh-khe')
  const places = [...suggestions.map(item => catalogPlaces.find(x => x.slug === item.slug) ?? { ...item, tomTat: item.lyDo }),
    ...catalogPlaces.filter(x => !suggestions.some(item => item.slug === x.slug))].slice(0, 3)
  const [theme, setTheme] = useState(() => document.documentElement.dataset.heritageTheme || 'drum')
  function changeTheme(value: string) {
    setTheme(value)
    document.documentElement.dataset.heritageTheme = value
    localStorage.setItem('heritage-theme', value)
  }
  const stories = catalogPlaces.filter(x => x.noiDung?.trim()).slice(-3)
  return <>
    <section className="edition-intro" aria-labelledby="edition-title">
      <div className="edition-copy">
        <p className="eyebrow"><img src="/images/theme/co-viet-nam.svg" alt="Quốc kỳ Việt Nam" width={26} height={18}/> CẨM NANG VĂN HÓA VIỆT NAM</p>
        <h1 id="edition-title">Mỗi miền đất,<br/><em>một dấu chân.</em></h1>
        <p className="edition-lede">Khám phá di sản Việt Nam, gặp gỡ người bản địa và lưu lại những câu chuyện trên đường đi.</p>
        <form className="edition-search" role="search" onSubmit={e => {
          e.preventDefault()
          const q = String(new FormData(e.currentTarget).get('q') ?? '').trim()
          navigate('/kham-pha' + qs({ q }))
        }}>
          <Search size={20} aria-hidden/><input aria-label="Tên di sản hoặc từ khóa" name="q" type="search" maxLength={100} placeholder="Bạn muốn đi đâu?"/>
          <button className="button primary" aria-label="Tìm di sản"><span>Tìm di sản</span><ArrowRight size={18}/></button>
        </form>
        <div className="edition-links"><Link to="/kham-pha"><Compass size={17}/>Khám phá di sản</Link><a href="#trai-nghiem"><Ticket size={17}/>Tìm trải nghiệm</a></div>
      </div>
      <HeritageCarousel places={catalogPlaces} />
    </section>
    <section className="home-section edition-destinations" id="diem-hen">
      <div className="section-heading" data-reveal><div><p className="eyebrow">{recommended.data?.phuongPhap === 'TF_IDF' && suggestions.length ? 'DÀNH RIÊNG CHO BẠN' : 'ĐIỂM ĐẾN NỔI BẬT'}</p>
        <h2>Những điểm hẹn <em>di sản</em></h2></div>
        <Link className="text-link" to="/kham-pha">Xem tất cả địa điểm <ArrowRight size={16} /></Link>
      </div>
      {!suggestions.length && <LoadState {...catalog} retry={catalog.reload} />}
      {catalog.data && !places.length && <Empty title="Chưa có di sản công khai." />}
      <div className="cards three journey-featured">{places.map(place => <PlaceCard key={place.slug} {...place} reason={suggestions.find(item=>item.slug===place.slug)?.lyDo} />)}</div>
    </section>
    <JourneyExperiences />
    <section className="home-section atlas-section" data-reveal>
      <div className="atlas-visual"><p className="eyebrow">BẢN ĐỒ VIỆT NAM</p>
        <img loading="lazy" src="/images/theme/viet-nam.svg" alt="Bản đồ Việt Nam có Hoàng Sa, Trường Sa, Phú Quốc và Bạch Long Vĩ" />
        <div className="inline"><a href="/images/theme/viet-nam.svg" target="_blank" rel="noreferrer">Xem bản đồ lớn</a><a href="/images/nguon-anh.html">Nguồn bản đồ</a></div>
      </div>
      <div className="atlas-copy"><p className="eyebrow"><Landmark size={16} /> CHUYỆN KỂ BÊN ĐƯỜNG</p><h2>Từ một địa danh, <em>mở ra một câu chuyện.</em></h2>
        <div className="story-links">{stories.map((x, index) => <Link key={x.slug} to={'/di-san/'+x.slug+'#cau-chuyen'}><span>0{index+1}</span>
          <span><small>{x.tinhThanh} · {x.loaiDiSan}</small><strong>{x.ten}</strong></span><ArrowRight size={17} /></Link>)}</div>
        <div className="inline block" aria-label="Chọn họa tiết nền"><button aria-pressed={theme==='drum'} className={theme==='drum'?'chip active':'chip'} onClick={()=>changeTheme('drum')}>Nền trống đồng</button><button aria-pressed={theme==='map'} className={theme==='map'?'chip active':'chip'} onClick={()=>changeTheme('map')}>Nền bản đồ</button></div>
      </div>
    </section>
    <section className="edition-next" data-reveal>
      <p className="eyebrow">HÀNH TRÌNH CỦA BẠN</p><h2>Chuyến đi tiếp theo <em>bắt đầu từ đâu?</em></h2>
      <div className="edition-actions">
        <Link to="/hanh-trinh" className="button primary"><BookOpen size={17}/>Mở hành trình</Link>
        <Link to="/luu-tru-an-uong"><BedDouble size={17}/>Lưu trú &amp; Ăn uống</Link>
        <Link to="/dong-gop"><ScrollText size={17}/>Góp một câu chuyện</Link>
      </div>
    </section>
    <CommunityLinks page="home" />
  </>
}
