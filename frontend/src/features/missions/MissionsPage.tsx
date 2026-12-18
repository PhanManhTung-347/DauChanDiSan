import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, Award, BookOpen, Check, CircleHelp, Compass, Lightbulb, MapPin, RefreshCw, Search, Trophy, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../shared/api'
import { Empty, Feedback, LoadState } from '../../shared/ui'
import type { Heritage, Page } from '../../shared/types'
import { MissionImage } from './MissionImage'
import { useAction, useResource } from '../../shared/hooks'
import { useSession } from '../accounts/session'
import { MissionWelcome } from './MissionWelcome'
import { missionCompleted, missionKind, progressPercent, type Mission } from './missionData'
import type { Community, Challenge } from './community'
import { categories, categoryKeys, type Filter } from './challengeData'
import { BadgeCollection, ChallengeCard, ProgressOverview, TripRecommendations, type Badge } from './ChallengeDashboard'
import './missions.css'

type Question = { cauHoiId: number; noiDung: string; luaChon: { luaChonId: number; noiDung: string }[] }
type Progress = { soDaDat: number; mucTieu: number; hoanThanhLucUtc?: string }
type Verdict = Progress & { traLoiDung: boolean; giaiThich?: string }
const kindInfo = {
  reading: { icon: BookOpen, label: 'Đọc & khám phá', action: 'Đọc và làm bài' },
  quiz: { icon: Lightbulb, label: 'Thử thách kiến thức', action: 'Mở câu hỏi' },
  checkin: { icon: MapPin, label: 'Check-in di sản', action: 'Xem nhiệm vụ check-in' },
}
const missionCategory = (m: Mission) => missionKind(m) === 'checkin' ? 'CHECK_IN' : 'KIEN_THUC'
const normalize = (text: string) => text.toLocaleLowerCase('vi-VN').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')

function reveal(id: string) {
  const target = document.getElementById(id)
  target?.focus({ preventScroll: true })
  target?.scrollIntoView({ block: 'start', behavior: 'instant' })
}

export function MissionsPage() {
  const { profile } = useSession()
  return <MissionBoard key={profile?.nguoiDungId ?? 'guest'} member={!!profile}/>
}

function MissionBoard({ member }: { member: boolean }) {
  const list = useResource<Mission[]>('/nhiem-vu')
  const catalog = useResource<Page<Heritage>>('/di-san?kichThuoc=100')
  const badges = useResource<Badge[]>(member ? '/nhiem-vu/huy-hieu/toi' : null)
  const community = useResource<Community>('/cong-dong')
  const [params, setParams] = useSearchParams()
  const [welcome, setWelcome] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const linked = params.get('thuThachId')
  const kind = linked === null ? filter : 'all'
  const query = linked === null ? search : ''
  const [selectedId, setSelectedId] = useState<number>()
  const listHeading = useRef<HTMLHeadingElement>(null)
  const introTrigger = useRef<HTMLButtonElement>(null)
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const selectedTrigger = useRef<HTMLButtonElement | null>(null)
  const selected = list.data?.find(m => m.nhiemVuId === selectedId)
  const challenges = community.data?.thuThach ?? []
  const highlighted = challenges.find(c => String(c.thuThachId) === linked)?.thuThachId
  const reading = list.data?.find(m => m.slugBaiDoc && !m.daNhanDiem && m.slugBaiDoc !== 'my-home-demo-thanh-khe')
  const needle = normalize(query.trim())
  const matches = (item: Mission | Challenge) => normalize([item.ten, item.moTa, item.tenHuyHieu,
    'tenDiaDiem' in item ? item.tenDiaDiem : kindInfo[missionKind(item)].label].join(' ')).includes(needle)
  const filtered = challenges.filter(c => (kind === 'all' || c.loai === kind) && matches(c))
  const shown = list.data?.filter(m => (kind === 'all' || missionCategory(m) === kind) && matches(m)) ?? []
  const total = filtered.length + shown.length
  const loading = community.loading || list.loading
  const refresh = () => { list.reload(); badges.reload(); community.reload() }

  useEffect(() => {
    if (highlighted == null) return
    const frame = requestAnimationFrame(() => reveal(`thu-thach-${highlighted}`))
    return () => cancelAnimationFrame(frame)
  }, [highlighted])

  function updateFilters(next: Filter, text: string) {
    setFilter(next); setSearch(text); setSelectedId(undefined)
    if (linked !== null) {
      const copy = new URLSearchParams(params)
      copy.delete('thuThachId')
      setParams(copy, { replace: true })
    }
  }
  function selectItem(item: Challenge | Mission) {
    if ('thuThachId' in item) {
      if (item.thuThachId === highlighted) reveal(`thu-thach-${highlighted}`)
      else setParams({ thuThachId: String(item.thuThachId) })
    } else {
      updateFilters('all', '')
      requestAnimationFrame(() => reveal(`nhiem-vu-${item.nhiemVuId}`))
    }
  }
  function dismiss(continueToList: boolean) {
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
  function resetFilters() { updateFilters('all', '') }

  return <div className="missions-page">
    <header className="missions-hero">
      <div className="missions-hero-copy">
        <img src="/images/di-san/hoi-an.webp" alt="" fetchPriority="high" width="900" height="650"/>
        <span className="missions-eyebrow"><Compass size={18}/> Dấu chân di sản</span>
        <h1>Thử thách di sản</h1>
        <div className="missions-hero-actions">
          <a className="button primary" href="#danh-sach-nhiem-vu">Chọn thử thách<ArrowDown size={16}/></a>
          <button ref={introTrigger} className="missions-guide" type="button" aria-haspopup="dialog" onClick={() => setWelcome(true)}><CircleHelp size={17}/> Cách tham gia</button>
        </div>
      </div>
      {member ? community.data ? <ProgressOverview data={community.data}/> : <LoadState {...community} retry={community.reload}/>
        : <div className="missions-login">
          <span className="missions-eyebrow"><Award size={17}/> Hộ chiếu di sản</span>
          <h2>Ghi lại dấu chân của bạn</h2>
          <p>Xem trước thử thách và câu hỏi. Đăng nhập để trả lời, lưu tiến độ và nhận huy hiệu khi đủ điều kiện.</p>
          <div><Link className="button primary" to="/dang-nhap" state={{ from: '/nhiem-vu' + (params.size ? '?' + params : '') }}>Đăng nhập tham gia<ArrowRight size={16}/></Link>
            <Link to="/bang-xep-hang"><Trophy size={16}/> Bảng xếp hạng</Link></div>
        </div>}
    </header>
    {member && community.data && <TripRecommendations data={community.data} onSelect={selectItem}/>}
    <section className="missions-library" aria-labelledby="danh-sach-nhiem-vu">
      <div className="missions-section-heading">
        <h2 ref={listHeading} tabIndex={-1} id="danh-sach-nhiem-vu">Chọn thử thách</h2>
        <label className="missions-search"><Search size={17}/><input type="search" aria-label="Tìm thử thách" maxLength={120} placeholder="Tìm thử thách, huy hiệu…" value={query} onChange={e => updateFilters(kind, e.target.value)}/></label>
      </div>
      <div className="missions-filters" role="group" aria-label="Loại thử thách">
        <button type="button" aria-pressed={kind === 'all'} onClick={() => updateFilters('all', query)}>Tất cả</button>
        {categoryKeys.map(key => {
          const { icon: Icon, label } = categories[key]
          return <button type="button" key={key} aria-pressed={kind === key} onClick={() => updateFilters(key, query)}><Icon size={15}/>{label}</button>
        })}
      </div>
      <div className="missions-result">
        <span role="status">{!loading && `${total} thử thách${kind !== 'all' || query ? ' phù hợp' : ''}`}</span>
        {(kind !== 'all' || query) && <button type="button" onClick={resetFilters}>Xóa bộ lọc<X size={13}/></button>}
        <a href="#bo-suu-tap" className="missions-collection-link"><Award size={17}/>{member ? 'Huy hiệu của tôi' : 'Xem huy hiệu'}<ArrowRight size={15}/></a>
      </div>
      {!member && <LoadState {...community} retry={community.reload}/>}
      {linked !== null && community.data && highlighted == null && <p role="status">Không tìm thấy thử thách này. Bạn có thể chọn một thử thách khác.</p>}
      {filtered.length > 0 && <div className="missions-grid">
        {filtered.map(c => <ChallengeCard key={c.thuThachId} challenge={c} member={member} readingSlug={reading?.slugBaiDoc} trip={community.data?.hanhTrinh ?? null} highlighted={highlighted === c.thuThachId}/>)}
      </div>}
      <LoadState {...list} retry={list.reload}/>
      {filtered.length > 0 && shown.length > 0 && <h2 className="missions-practice">Nhiệm vụ thực hành</h2>}
      <div className="missions-grid">{shown.map(m => {
        const info = kindInfo[missionKind(m)], Icon = info.icon, done = member && missionCompleted(m), progress = member ? progressPercent(m) : undefined
        return <article id={`nhiem-vu-${m.nhiemVuId}`} tabIndex={-1} className={'mission-card' + (done ? ' is-complete' : '')} key={m.nhiemVuId}>
          <div className="mission-cover"><MissionImage mission={m} catalog={catalog.data}/><span className={'mission-type type-' + missionKind(m)}><Icon size={13}/>{info.label}</span>{done && <span className="mission-done"><Check size={13}/> Hoàn thành</span>}</div>
          <div className="mission-body"><h3>{m.ten}</h3><p className="mission-description">{m.moTa}</p>
            <div className="mission-reward"><Award size={17}/><div><small>{m.tenHuyHieu ? 'HUY HIỆU CÓ THỂ NHẬN' : m.slugBaiDoc ? 'PHẦN THƯỞNG' : 'KHÁM PHÁ & HỌC HỎI'}</small><strong>{m.tenHuyHieu ?? (m.slugBaiDoc ? 'Điểm di sản' : 'Kiến thức di sản')}</strong></div></div>
            {m.slugBaiDoc && <p className="mission-condition">{member && m.daNhanDiem ? <><Check size={14}/> Đã nhận điểm di sản.</> : `Đúng ít nhất ${Math.ceil(2 * m.soCauHoi / 3)}/${m.soCauHoi} câu trong một lượt để nhận điểm lần đầu.`}</p>}
            {m.mucTieu != null && <div className="mission-progress"><div><span>{member && m.hoanThanhLucUtc ? 'Đã hoàn thành' : member ? 'Tiến độ của bạn' : 'Mục tiêu'}</span><b>{member ? `${m.soDaDat ?? '—'}/${m.mucTieu}` : m.mucTieu}</b></div>
              {progress !== undefined && <div className="mission-progress-track" role="progressbar" aria-label={'Tiến độ ' + m.ten} aria-valuemin={0} aria-valuemax={m.mucTieu} aria-valuenow={Math.min(m.soDaDat!,m.mucTieu)}><span style={{width:`${progress}%`}}/></div>}
              <small>{m.loai === 'QUIZ' ? 'Câu từng trả lời đúng' : `Di sản khác nhau${m.tenLoaiDiSan ? ' thuộc loại ' + m.tenLoaiDiSan : ''}`}</small></div>}
            {m.slugBaiDoc ? <Link className="mission-action" aria-label={'Đọc và làm bài tự chọn: ' + m.ten} to={'/di-san/' + m.slugBaiDoc + '#bai-kiem-tra'}>{info.action}<ArrowRight size={17}/></Link> : <button type="button" className="mission-action" aria-label={'Xem nhiệm vụ: ' + m.ten} aria-expanded={selectedId === m.nhiemVuId} aria-controls="chi-tiet-nhiem-vu" onClick={e => openMission(m,e.currentTarget)}>{info.action}<ArrowRight size={17}/></button>}
          </div>
        </article>
      })}</div>
      {!loading && !total && !community.error && !list.error && <Empty title={kind === 'all' && !query ? 'Chưa có thử thách đang mở.' : 'Chưa tìm thấy thử thách phù hợp.'}>{(kind !== 'all' || query) && <button className="button outline" type="button" onClick={resetFilters}>Xem tất cả thử thách</button>}</Empty>}
      {selected && <section className="mission-detail" id="chi-tiet-nhiem-vu" aria-labelledby="mission-detail-title"><div className="mission-detail-heading"><div><span className="missions-eyebrow">CÙNG THỬ SỨC</span><h2 ref={detailHeading} tabIndex={-1} id="mission-detail-title">{selected.ten}</h2></div><button type="button" className="button outline" onClick={closeMission}><X size={15}/>Đóng nhiệm vụ</button></div><p>{selected.moTa}</p><MissionDetail key={selected.nhiemVuId} mission={selected} member={member} refresh={refresh}/></section>}
    </section>
    <section className="missions-badges" id="bo-suu-tap">
      <span className="missions-eyebrow"><Award size={17}/> Bộ sưu tập dấu ấn</span>
      <h2>{member ? 'Huy hiệu của tôi' : 'Huy hiệu có thể nhận'}</h2>
      <LoadState {...badges} retry={badges.reload}/>
      {!loading && !badges.loading && <BadgeCollection member={member} earned={badges.data} challenges={challenges} missions={list.data ?? []} onSelect={selectItem}/>}
    </section>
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
