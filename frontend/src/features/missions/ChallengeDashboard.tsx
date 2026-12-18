import { ArrowRight, Award, BookOpen, Check, CircleCheck, Compass, LockKeyhole, MapPin, Route, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { vnDate } from '../../shared/format'
import { level, nextLevel } from '../accounts/ranking'
import type { Challenge, Community } from './community'
import { categories, challengeAction, challengeUrl, tripSuggestions } from './challengeData'
import type { Mission } from './missionData'

export function ProgressOverview({ data }: { data: Community }) {
  const next = nextLevel(data.diem)
  return <section className="missions-overview" aria-label="Tiến độ của bạn">
    <div className="missions-level">
      <span className="missions-seal"><Compass size={27} strokeWidth={1.3}/></span>
      <div><span className="missions-eyebrow">Cấp độ hiện tại</span><h2>{level(data.diem)}</h2></div>
    </div>
    <div className="missions-score"><strong>{data.diem.toLocaleString('vi-VN')} điểm</strong>
      <Link to="/bang-xep-hang" title="Bảng xếp hạng"><Trophy size={15}/>{data.hang == null ? 'Chưa xếp hạng' : `Hạng #${data.hang}`}<ArrowRight size={13}/></Link>
    </div>
    {next !== null ? <><progress aria-label="Điểm đến cấp tiếp theo" value={data.diem} max={next}/>
      <p>Còn <b>{next - data.diem} điểm</b> để lên cấp {level(next)}.</p></> : <p>Bạn đã đạt cấp cao nhất.</p>}
    <div className="missions-stats">
      <span><CircleCheck size={16}/><b>{data.soHoanThanh}</b> Hoàn thành</span>
      <a href="#bo-suu-tap"><Award size={16}/><b>{data.soHuyHieu}</b> Huy hiệu</a>
      <Link to="/ho-chieu"><BookOpen size={16}/> Hộ chiếu</Link>
    </div>
  </section>
}

export function TripRecommendations({ data, onSelect }: { data: Community; onSelect: (c: Challenge) => void }) {
  const trip = data.hanhTrinh
  const picks = tripSuggestions(data)
  if (!trip || !picks.length) return <div className="missions-trip-empty">
    <Route size={21}/><span>{trip ? 'Chưa có thử thách mới phù hợp với hành trình này.' : 'Lên lịch chuyến đi để nhận gợi ý thử thách theo điểm đến.'}</span>
    <Link to={trip ? `/hanh-trinh?hanhTrinhId=${trip.hanhTrinhId}` : '/hanh-trinh'}>{trip ? 'Mở hành trình' : 'Tạo hành trình'}<ArrowRight size={15}/></Link>
  </div>
  return <section className="missions-trip" aria-label="Gợi ý theo hành trình">
    <div className="missions-trip-title"><span className="missions-eyebrow"><Route size={17}/> Gợi ý theo hành trình</span>
      <h2><Link to={`/hanh-trinh?hanhTrinhId=${trip.hanhTrinhId}`}>{trip.tieuDe} <ArrowRight size={16}/></Link></h2>
    </div>
    {picks.map(c => {
      const Icon = categories[c.loai].icon
      return <button key={c.thuThachId} type="button" onClick={() => onSelect(c)}>
        <Icon size={19}/><span>{c.ten}<small>{c.soDaDat}/{c.mucTieu} {categories[c.loai].unit}{c.diemThuong > 0 && ` · +${c.diemThuong} điểm`}</small></span><ArrowRight size={15}/>
      </button>
    })}
  </section>
}

export function ChallengeCard({ challenge: c, member, trip, highlighted, readingSlug }: {
  challenge: Challenge; member: boolean; trip: Community['hanhTrinh']; highlighted: boolean; readingSlug?: string
}) {
  const { label, icon: Icon, unit } = categories[c.loai]
  const done = member && !!c.hoanThanhLucUtc
  const action = challengeAction(c, trip, readingSlug)
  const login = !member && action.private
  return <article id={`thu-thach-${c.thuThachId}`} tabIndex={-1} aria-labelledby={`challenge-name-${c.thuThachId}`}
    className={`challenge-card category-${c.loai}${done ? ' is-complete' : ''}${highlighted ? ' is-highlighted' : ''}`}>
    <div className="challenge-header">
      <span><Icon size={18}/>{label}</span>
      {done ? <span className="challenge-complete"><Check size={14}/>Hoàn thành</span> : c.diemThuong > 0 && <b>+{c.diemThuong} điểm</b>}
    </div>
    <h3 id={`challenge-name-${c.thuThachId}`}>{c.ten}</h3>
    {c.tenDiaDiem && <div className="challenge-place"><MapPin size={13}/>{c.tenDiaDiem}</div>}
    <p>{c.moTa}</p>
    {c.tenHuyHieu && <div className="challenge-award"><Award size={16}/> Huy hiệu: {c.tenHuyHieu}</div>}
    <div className="mission-progress">
      <div><span>{member ? 'Tiến độ' : 'Mục tiêu'}</span><b>{member ? `${c.soDaDat}/` : ''}{c.mucTieu} {unit}</b></div>
      {member && c.mucTieu > 0 && <progress value={Math.min(c.soDaDat, c.mucTieu)} max={c.mucTieu} aria-label={'Tiến độ ' + c.ten}/>}
      {done ? <small>Hoàn thành ngày {vnDate(c.hoanThanhLucUtc!)}</small> : c.ketThucUtc && <small>Hạn tham gia: {vnDate(c.ketThucUtc)}</small>}
    </div>
    <Link className="mission-action" to={done ? '/ho-chieu' : login ? '/dang-nhap' : action.to}
      state={login ? { from: challengeUrl(c) } : undefined}>
      {done ? 'Xem hộ chiếu' : login ? `Đăng nhập để ${action.label.toLocaleLowerCase('vi-VN')}` : action.label}<ArrowRight size={17}/>
    </Link>
  </article>
}

export type Badge = { huyHieuId: number; ten: string; nhanLucUtc?: string }

export function BadgeCollection({ member, earned, challenges, missions, onSelect }: {
  member: boolean; earned?: Badge[]; challenges: Challenge[]; missions: Mission[]; onSelect: (c: Challenge | Mission) => void
}) {
  // Community awards come from confirmed completions, separate from the legacy badge endpoint.
  const received = (earned ?? []).map(b => ({ key: `badge-${b.huyHieuId}`, name: b.ten, date: b.nhanLucUtc }))
  const locked = new Map<string, Challenge | Mission>()
  for (const c of challenges) {
    if (!c.tenHuyHieu) continue
    if (member && c.hoanThanhLucUtc) received.push({ key: `challenge-${c.thuThachId}`, name: c.tenHuyHieu, date: c.hoanThanhLucUtc })
    else locked.set(`challenge-${c.thuThachId}`, c)
  }
  // Do not label legacy badges as locked until the member's collection loads.
  if (!member || earned) {
    const ids = new Set(earned?.map(b => b.huyHieuId))
    for (const m of missions) {
      if (!m.tenHuyHieu || (m.huyHieuId != null ? ids.has(m.huyHieuId) : earned?.some(b => b.ten === m.tenHuyHieu))) continue
      locked.set(`badge-${m.huyHieuId ?? m.tenHuyHieu}`, m)
    }
  }
  return <>
    {locked.size > 0 && <p>Chọn một huy hiệu để xem thử thách cần hoàn thành.</p>}
    {!received.length && !locked.size && <p>Chưa có huy hiệu để hiển thị.</p>}
    <div className="missions-badge-list">
      {received.map(b => <div key={b.key} className="missions-earned">
        <span className="missions-seal"><Award size={23}/></span><span>{b.name}<small>Đã nhận{b.date && ` · ${vnDate(b.date)}`}</small></span>
      </div>)}
      {[...locked].map(([key, item]) => <button key={key} type="button" onClick={() => onSelect(item)}>
        <span className="missions-seal"><LockKeyhole size={19}/></span><span>{item.tenHuyHieu}<small>Chưa mở khóa · {item.ten}</small></span><ArrowRight size={15}/>
      </button>)}
    </div>
  </>
}
