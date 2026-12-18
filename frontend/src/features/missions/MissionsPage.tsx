import { useRef, useState } from 'react'
import { ArrowDown, ArrowRight, Award, BookOpen, Check, CircleHelp, Compass, Footprints, Lightbulb, MapPin, RefreshCw, Search, Sparkles, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import { Empty, Feedback, LoadState } from '../../shared/ui'
import type { Heritage, Page } from '../../shared/types'
import { MissionImage } from './MissionImage'
import { useAction, useResource } from '../../shared/hooks'
import { useSession } from '../accounts/session'
import { MissionWelcome } from './MissionWelcome'
import { missionCompleted, missionKind, missionKinds, progressPercent, type Mission, type MissionKind } from './missionData'
import './missions.css'

type Question = { cauHoiId: number; noiDung: string; luaChon: { luaChonId: number; noiDung: string }[] }
type Progress = { soDaDat: number; mucTieu: number; hoanThanhLucUtc?: string }
type Verdict = Progress & { traLoiDung: boolean; giaiThich?: string }
type Badge = { huyHieuId: number; ten: string }
const introKey = 'dcds.missions.welcome.v1'
const kindInfo = {
  reading: { icon: BookOpen, label: 'Đọc & khám phá', action: 'Đọc câu chuyện' },
  quiz: { icon: Lightbulb, label: 'Thử thách kiến thức', action: 'Khám phá nhiệm vụ' },
  checkin: { icon: MapPin, label: 'Check-in di sản', action: 'Khám phá nhiệm vụ' },
}
const firstVisit = () => { try { return sessionStorage.getItem(introKey) !== 'seen' } catch { return true } }

export function MissionsPage() {
  const { profile } = useSession()
  return <MissionBoard key={profile?.nguoiDungId ?? 'guest'} member={!!profile}/>
}

function MissionBoard({ member }: { member: boolean }) {
  const list = useResource<Mission[]>('/nhiem-vu')
  const catalog = useResource<Page<Heritage>>('/di-san?kichThuoc=100')
  const badges = useResource<Badge[]>(member ? '/nhiem-vu/huy-hieu/toi' : null)
  const [welcome, setWelcome] = useState(firstVisit)
  const [kind, setKind] = useState<MissionKind>('all')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<number>()
  const listHeading = useRef<HTMLHeadingElement>(null)
  const introTrigger = useRef<HTMLButtonElement>(null)
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const selectedTrigger = useRef<HTMLButtonElement | null>(null)
  const selected = list.data?.find(m => m.nhiemVuId === selectedId)
  const shown = list.data?.filter(m => (kind === 'all' || missionKind(m) === kind) && (m.ten + ' ' + m.moTa).toLocaleLowerCase('vi-VN').includes(query.trim().toLocaleLowerCase('vi-VN')))
  const refresh = () => { list.reload(); badges.reload() }
  function dismiss(continueToList: boolean) {
    try { sessionStorage.setItem(introKey, 'seen') } catch { /* Intro remains optional when storage is unavailable. */ }
    setWelcome(false)
    requestAnimationFrame(() => {
      if (continueToList) {
        listHeading.current?.focus({preventScroll:true})
        listHeading.current?.scrollIntoView({block:'start',behavior:'instant'})
      } else introTrigger.current?.focus()
    })
  }
  function openMission(m: Mission, trigger: HTMLButtonElement) {
    setSelectedId(m.nhiemVuId); selectedTrigger.current = trigger
    requestAnimationFrame(() => detailHeading.current?.focus())
  }
  function closeMission() {
    setSelectedId(undefined)
    requestAnimationFrame(() => selectedTrigger.current?.focus())
  }
  function resetFilters() { setQuery(''); setKind('all') }

  return <div className="missions-page">
    <header className="missions-hero">
      <div className="missions-hero-copy"><span className="missions-eyebrow"><span/> HỌC HỎI · KHÁM PHÁ · KẾT NỐI</span>
        <h1>Nhiệm vụ di sản<span>Mỗi khám phá, <br/><em>một dấu ấn riêng.</em></span></h1>
        <p>Đi qua những câu chuyện, thử sức với kiến thức và lưu lại dấu chân của bạn trên hành trình khám phá di sản Việt Nam.</p>
        <div className="missions-hero-actions"><a className="button primary" href="#danh-sach-nhiem-vu">Khám phá nhiệm vụ<ArrowDown size={16}/></a>
          <button ref={introTrigger} className="missions-guide" type="button" onClick={() => setWelcome(true)}><CircleHelp size={17}/> Cách tham gia</button></div>
        <div className="missions-hero-note"><Award size={18}/><span>Học điều mới. Tích điểm di sản. Sưu tập huy hiệu.</span></div>
      </div>
      <div className="missions-hero-photo"><img src="/images/di-san/hoi-an.webp" alt="Phố cổ Hội An bên dòng sông về đêm" fetchPriority="high" width="900" height="650"/>
        <div className="missions-photo-label"><MapPin size={14}/><span>Phố cổ Hội An<small>MỘT ĐIỂM ĐẾN, NHIỀU CÂU CHUYỆN</small></span></div>
        <span className="missions-stamp" aria-hidden="true"><Compass size={28} strokeWidth={1.2}/><span>ĐI ĐỂ HIỂU<br/>HIỂU ĐỂ YÊU</span></span>
      </div>
    </header>
    <div className="missions-how" aria-label="Ba cách khám phá"><span><BookOpen size={18}/><b>01</b> Đọc câu chuyện</span><span><Lightbulb size={18}/><b>02</b> Thử thách kiến thức</span><span><Footprints size={18}/><b>03</b> Ghé thăm di sản</span></div>
    {!member && <div className="missions-login"><span><Compass size={21}/><span><strong>Hành trình của bạn bắt đầu từ đây</strong><small>Bạn có thể xem nhiệm vụ trước. Đăng nhập để trả lời, lưu tiến độ và nhận phần thưởng theo điều kiện từng nhiệm vụ.</small></span></span><Link to="/dang-nhap" state={{from:'/nhiem-vu'}}>Đăng nhập tham gia<ArrowRight size={16}/></Link></div>}
    <section className="missions-library" aria-labelledby="danh-sach-nhiem-vu">
      <div className="missions-section-heading"><div><span className="missions-eyebrow">CHỌN MỘT ĐIỀU ĐỂ BẮT ĐẦU</span><h2 ref={listHeading} tabIndex={-1} id="danh-sach-nhiem-vu">Một nhiệm vụ, một khám phá</h2></div>
        <a href="#bo-suu-tap" className="missions-collection-link"><Award size={17}/>{member?'Huy hiệu của tôi':'Về phần thưởng'}<ArrowRight size={15}/></a></div>
      <div className="missions-toolbar"><div className="missions-filters" role="group" aria-label="Loại nhiệm vụ">{missionKinds.map(k => <button type="button" key={k.key} aria-pressed={kind === k.key} onClick={() => {setKind(k.key);setSelectedId(undefined)}}>{k.label}{list.data && <span>{list.data.filter(m => k.key === 'all' || missionKind(m) === k.key).length}</span>}</button>)}</div>
        <label className="missions-search"><Search size={17}/><input type="search" aria-label="Tìm nhiệm vụ" maxLength={120} placeholder="Bạn muốn khám phá gì?" value={query} onChange={e => {setQuery(e.target.value);setSelectedId(undefined)}}/></label></div>
      <div className="missions-result"><span role="status">{shown ? `${shown.length} nhiệm vụ đang mở${kind !== 'all' || query ? ' phù hợp' : ' để bạn khám phá'}` : 'Danh sách nhiệm vụ'}</span>
        {(kind !== 'all' || query) && <button type="button" onClick={resetFilters}>Xóa bộ lọc<X size={13}/></button>}</div>
      <LoadState {...list} retry={list.reload}/>
      <div className="missions-grid">{shown?.map(m => {
        const info = kindInfo[missionKind(m)], Icon = info.icon, done = member && missionCompleted(m), progress = member ? progressPercent(m) : undefined
        return <article className={'mission-card' + (done ? ' is-complete' : '')} key={m.nhiemVuId}>
          <div className="mission-cover"><MissionImage mission={m} catalog={catalog.data}/><span className={'mission-type type-' + missionKind(m)}><Icon size={13}/>{info.label}</span>{done && <span className="mission-done"><Check size={13}/> Hoàn thành</span>}</div>
          <div className="mission-body"><h3>{m.ten}</h3><p className="mission-description">{m.moTa}</p>
            <div className="mission-reward"><Award size={17}/><div><small>{m.tenHuyHieu ? 'HUY HIỆU CÓ THỂ NHẬN' : m.slugBaiDoc ? 'PHẦN THƯỞNG' : 'KHÁM PHÁ & HỌC HỎI'}</small><strong>{m.tenHuyHieu ?? (m.slugBaiDoc ? 'Điểm di sản' : 'Kiến thức di sản')}</strong></div></div>
            {m.slugBaiDoc && <p className="mission-condition">{member && m.daNhanDiem ? <><Check size={14}/> Đã nhận điểm di sản.</> : `Đúng ít nhất ${Math.ceil(2 * m.soCauHoi / 3)}/${m.soCauHoi} câu trong một lượt để nhận điểm lần đầu.`}</p>}
            {m.mucTieu != null && <div className="mission-progress"><div><span>{m.hoanThanhLucUtc ? 'Đã hoàn thành' : member ? 'Tiến độ của bạn' : 'Mục tiêu'}</span><b>{member ? `${m.soDaDat ?? '—'}/${m.mucTieu}` : m.mucTieu}</b></div>
              {progress !== undefined && <div className="mission-progress-track" role="progressbar" aria-label={'Tiến độ ' + m.ten} aria-valuemin={0} aria-valuemax={m.mucTieu} aria-valuenow={Math.min(m.soDaDat!,m.mucTieu)}><span style={{width:`${progress}%`}}/></div>}
              <small>{m.loai === 'QUIZ' ? 'Câu từng trả lời đúng' : `Di sản khác nhau${m.tenLoaiDiSan ? ' thuộc loại ' + m.tenLoaiDiSan : ''}`}</small></div>}
            {m.slugBaiDoc ? <Link className="mission-action" aria-label={'Đọc và làm bài tự chọn: ' + m.ten} to={'/di-san/' + m.slugBaiDoc + '#bai-kiem-tra'}>{info.action}<ArrowRight size={17}/></Link> : <button type="button" className="mission-action" aria-label={'Xem nhiệm vụ: ' + m.ten} aria-expanded={selectedId === m.nhiemVuId} aria-controls="chi-tiet-nhiem-vu" onClick={e => openMission(m,e.currentTarget)}>{info.action}<ArrowRight size={17}/></button>}
          </div>
        </article>
      })}</div>
      {shown?.length === 0 && <Empty title={list.data?.length === 0 ? 'Chưa có nhiệm vụ đang mở.' : 'Chưa tìm thấy nhiệm vụ phù hợp.'}>{!!list.data?.length && <button className="button outline" type="button" onClick={resetFilters}>Xem tất cả nhiệm vụ</button>}</Empty>}
      {selected && <section className="mission-detail" id="chi-tiet-nhiem-vu" aria-labelledby="mission-detail-title"><div className="mission-detail-heading"><div><span className="missions-eyebrow">CÙNG THỬ SỨC</span><h2 ref={detailHeading} tabIndex={-1} id="mission-detail-title">{selected.ten}</h2></div><button type="button" className="button outline" onClick={closeMission}><X size={15}/>Đóng nhiệm vụ</button></div><p>{selected.moTa}</p><MissionDetail key={selected.nhiemVuId} mission={selected} member={member} refresh={refresh}/></section>}
    </section>
    <section className="missions-badges" id="bo-suu-tap"><div className="missions-badge-mark"><Award size={32} strokeWidth={1.3}/></div><div><span className="missions-eyebrow">BỘ SƯU TẬP DẤU ẤN</span><h2>{member ? 'Huy hiệu của tôi' : 'Khám phá hôm nay, lưu dấu mai sau'}</h2>
      {member ? <><LoadState {...badges} retry={badges.reload}/>{badges.data?.length === 0 && <p>Một bộ sưu tập đang chờ bạn bắt đầu. Hoàn thành nhiệm vụ có huy hiệu để nhận dấu ấn đầu tiên.</p>}<div className="missions-earned">{badges.data?.map(b => <span key={b.huyHieuId}><Award size={18}/>{b.ten}</span>)}</div></> : <p>Một số nhiệm vụ có huy hiệu, các bài đọc có thể tích điểm di sản. Xem điều kiện trên từng thẻ trước khi bắt đầu.</p>}
    </div><Sparkles className="missions-badges-sparkle" size={29} strokeWidth={1}/></section>
    <a className="missions-image-credit" href="/images/nguon-anh.html">Nguồn hình ảnh</a>
    {welcome && <MissionWelcome onDismiss={dismiss}/>}
  </div>
}

function MissionDetail({ mission, member, refresh }: { mission: Mission; member: boolean; refresh: () => void }) {
  const endpoint = `/nhiem-vu/${mission.nhiemVuId}`
  const questions = useResource<Question[]>(mission.loai === 'QUIZ' ? endpoint + '/cau-hoi' : null)
  const [answers, setAnswers] = useState<Record<number, Verdict & { choice: string }>>({})
  const action = useAction()
  return <div className="mission-task-content"><LoadState {...questions} retry={questions.reload}/>
    {!member && <p className="mission-detail-login"><Link to="/dang-nhap" state={{from:'/nhiem-vu'}}>Đăng nhập để trả lời và lưu tiến độ<ArrowRight size={15}/></Link></p>}
    {questions.data?.map((q,i) => { const result = answers[q.cauHoiId]; return <div className="quiz" key={q.cauHoiId}>
      <h3><span>Câu {i+1}.</span> {q.noiDung}</h3><div className="mission-answers">{q.luaChon.map(o => <button type="button" className="button outline" key={o.luaChonId} disabled={!member || action.busy}
        onClick={() => void action.run(async () => {
          const verdict = await api<Verdict>(`/nhiem-vu/cau-hoi/${q.cauHoiId}/tra-loi`, 'POST', { luaChonId: o.luaChonId })
          setAnswers(prev => ({...prev,[q.cauHoiId]:{...verdict,choice:o.noiDung}})); refresh()
        },'')}>{o.noiDung}</button>)}</div>
      {result && <p role="status"><strong>{result.choice} — {result.traLoiDung ? 'Đúng.' : 'Chưa đúng.'}</strong> {result.giaiThich} {!result.traLoiDung && 'Bạn có thể thử lại.'}</p>}
    </div>})}
    {mission.loai !== 'QUIZ' && <><p>Mỗi di sản chỉ được tính một lần trong thời gian nhiệm vụ.</p><div className="mission-checkin-actions"><Link className="button primary" to="/check-in"><MapPin size={16}/>Đi check-in</Link>
      {member && <button type="button" className="button outline" disabled={action.busy} onClick={() => void action.run(async () => {
        await api<Progress>(endpoint + '/tien-do','POST'); refresh()
      },'Đã kiểm tra lại tiến độ check-in.')}><RefreshCw size={15}/>Kiểm tra tiến độ</button>}</div></>}
    <Feedback error={action.error} message={action.message}/>
  </div>
}
