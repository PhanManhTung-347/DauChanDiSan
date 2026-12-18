import { ArrowRight, Award, BookOpen, Flag, Stamp, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useResource } from '../../shared/hooks'
import type { Experience, Heritage } from '../../shared/types'
import { LoadState } from '../../shared/ui'
import { useSession } from '../accounts/session'
import type { Community, Challenge } from '../missions/community'
import './CommunityLinks.css'

type Context =
  | { page: 'home' }
  | { page: 'heritage'; place: Heritage }
  | { page: 'experience'; experience: Experience }
  | { page: 'tickets'; experienceIds: number[] }
  | { page: 'journal' | 'contributions'; diSanId?: number | null }

type Scope = {
  diSanId?: number | null
  tinhThanhId?: number
  loaiDiSanId?: number
  traiNghiemId?: number | null
}

function matches(c: Challenge, target: Scope) {
  return (c.diSanId == null || c.diSanId === target.diSanId)
    && (c.traiNghiemId == null || c.traiNghiemId === target.traiNghiemId)
    && (c.tinhThanhId == null || c.tinhThanhId === target.tinhThanhId)
    && (c.loaiDiSanId == null || c.loaiDiSanId === target.loaiDiSanId)
}

function relevant(c: Challenge, context: Context) {
  switch (context.page) {
    case 'home': return true
    case 'heritage': return ['CHECK_IN', 'TINH_THANH', 'KIEN_THUC'].includes(c.loai) && matches(c, context.place)
    case 'experience': return c.loai === 'TRAI_NGHIEM' && matches(c, context.experience)
    case 'tickets': return c.loai === 'TRAI_NGHIEM' && (c.traiNghiemId == null || context.experienceIds.includes(c.traiNghiemId))
    case 'journal': return c.loai === 'NHAT_KY' && matches(c, context)
    case 'contributions': return c.loai === 'DONG_GOP' && matches(c, context)
  }
}

function utc(value: string) {
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(value) ? value : value + 'Z')
}

function featured(challenges: Challenge[]) {
  const now = Date.now()
  const active = challenges.filter(c => utc(c.batDauUtc) <= now && (!c.ketThucUtc || utc(c.ketThucUtc) > now))
  const unfinished = active.filter(c => !c.hoanThanhLucUtc)
  return unfinished.find(c => c.diSanId != null || c.traiNghiemId != null)
    ?? unfinished.find(c => c.tinhThanhId != null || c.loaiDiSanId != null)
    ?? unfinished[0] ?? active[0]
}

const challengePath = (c: Challenge) => `/nhiem-vu?thuThachId=${c.thuThachId}`
const attendance = '+40 điểm cho lần đầu đối tác xác nhận bạn đã tham gia mỗi trải nghiệm. Đặt vé chưa được tính điểm.'

function description(context: Context, data?: Community) {
  switch (context.page) {
    case 'home': return data
      ? `${data.diem.toLocaleString('vi-VN')} điểm · ${data.soDiSan} di sản · ${data.soTinh} tỉnh thành · ${data.soHuyHieu} huy hiệu${data.hang != null ? ` · Hạng ${data.hang}` : ''}`
      : 'Check-in GPS, đọc chuyện di sản và thử sức với các thử thách để sưu tầm huy hiệu.'
    case 'heritage': {
      const id = context.place.diSanId
      const visit = data?.daCheckIn.includes(id) ? 'Đã check-in GPS tại đây.' : '+30 điểm lần đầu check-in GPS tại đây, +20 điểm nếu là lần đầu ở tỉnh thành này.'
      return data?.daHoc.includes(id) ? `${visit} Đã đạt bài kiểm tra.` : visit
    }
    case 'experience': return data?.daThamGia.includes(context.experience.traiNghiemId)
      ? 'Bạn đã tham gia trải nghiệm này. Điểm chỉ tính cho lần đầu.' : attendance
    case 'tickets': return data ? `${data.soTraiNghiem} trải nghiệm trong hộ chiếu. ${attendance}` : attendance
    case 'contributions': return '+25 điểm cho mỗi đóng góp không trùng lặp được Ban văn hóa duyệt.'
      + (data ? ` Đã ghi nhận: ${data.soDongGop}.` : '')
    case 'journal': return 'Chỉ ghi chép gắn với check-in GPS mới được tính cho huy hiệu nhật ký. Viết bài không cộng điểm.'
  }
}

function PassportLinks({ ranking = false }: { ranking?: boolean }) {
  return <div className="community-actions">
    <Link to="/ho-chieu"><BookOpen size={16} aria-hidden /> Hộ chiếu</Link>
    <Link to="/nhiem-vu"><Flag size={16} aria-hidden /> Thử thách</Link>
    {ranking && <Link to="/bang-xep-hang"><Trophy size={16} aria-hidden /> Xếp hạng</Link>}
  </div>
}

export function CommunityLinks(context: Context) {
  const { profile, loading } = useSession()
  if (loading) return null
  return <CommunityPanel key={profile?.nguoiDungId ?? 'guest'} context={context} member={!!profile} />
}

function CommunityPanel({ context, member }: { context: Context; member: boolean }) {
  const { data } = useResource<Community>('/cong-dong')
  const sample = (context.page === 'experience' && (context.experience.slug.startsWith('demo-hoi-an-') || context.experience.ten.startsWith('[DEMO]')))
    || (context.page === 'heritage' && context.place.slug === 'my-home-demo-thanh-khe')
  const challenge = !sample && featured(data?.thuThach.filter(c => relevant(c, context)) ?? [])
  const home = context.page === 'home'
  return <section className={`community-panel community-${context.page}`} aria-label="Hộ chiếu và thử thách">
    <div className="community-main">
      <div className="community-copy">
        <strong><Stamp size={19} aria-hidden /> {home ? 'Hộ chiếu di sản' : 'Dấu ấn trong hộ chiếu'}</strong>
        <span>{sample ? 'Hoạt động này không tính điểm cộng đồng.' : description(context, member ? data : undefined)}</span>
      </div>
      <PassportLinks ranking={home} />
    </div>
    {challenge && <Link className="community-challenge" to={challengePath(challenge)}>
      <Award size={17} aria-hidden />
      <span>{challenge.ten}{challenge.tenHuyHieu && challenge.tenHuyHieu !== challenge.ten && ` · ${challenge.tenHuyHieu}`}</span>
      {member && <b>{challenge.hoanThanhLucUtc ? 'Đã hoàn thành' : `${challenge.soDaDat}/${challenge.mucTieu}`}</b>}
      <ArrowRight size={16} aria-hidden />
    </Link>}
  </section>
}

// Only the trip page fetches the passport. A previous visit is not evidence for this trip.
export function StopCommunityLink({ community, diSanId, traiNghiemId, upcoming }: Scope & { community?: Community; upcoming: boolean }) {
  if (!diSanId && !traiNghiemId) return null
  const stop = community?.diemDen?.find(p => traiNghiemId ? p.traiNghiemId === traiNghiemId : p.diSanId === diSanId)
  if (stop?.laMau) return null
  const challenge = featured(community?.thuThach.filter(c =>
    (traiNghiemId ? c.loai === 'TRAI_NGHIEM' : c.loai === 'CHECK_IN' || c.loai === 'TINH_THANH')
    && matches(c, stop ?? { diSanId, traiNghiemId })) ?? [])
  const recorded = traiNghiemId ? community?.daThamGia.includes(traiNghiemId) : diSanId && community?.daCheckIn.includes(diSanId)
  const hint = traiNghiemId ? '+40 điểm lần đầu được xác nhận đã tham gia' : '+30 điểm lần đầu check-in GPS tại đây'
  return <div className="community-stop">
    {upcoming && community && !recorded && <span>{hint}</span>}
    <Link to={challenge ? challengePath(challenge) : '/ho-chieu'}>
      <Stamp size={15} aria-hidden /> {challenge ? `Thử thách: ${challenge.ten}` : 'Hộ chiếu di sản'} <ArrowRight size={14} aria-hidden />
    </Link>
  </div>
}

type TripAchievements = {
  diem: number; soCheckIn: number; soTraiNghiem: number
  thanhTich: { ten: string; tenHuyHieu: string | null; diemThuong: number }[]
}

export function TripCommunityLinks({ tripId }: { tripId: number }) {
  const results = useResource<TripAchievements>(`/cong-dong/hanh-trinh/${tripId}`)
  const trip = results.data
  return <section className="community-panel" aria-label="Thành tích hành trình">
    <div className="community-main">
      <div className="community-copy">
        <strong><Award size={19} aria-hidden /> Thành tích hành trình</strong>
        <LoadState {...results} retry={results.reload} />
        {trip && <span>{trip.diem.toLocaleString('vi-VN')} điểm · {trip.soCheckIn} check-in GPS · {trip.soTraiNghiem} trải nghiệm đã xác thực</span>}
        <span>Điểm dừng tự đánh dấu không được cộng điểm.</span>
      </div>
      <PassportLinks ranking />
    </div>
    {trip && trip.thanhTich.length > 0 && <ul className="community-awards">
      {trip.thanhTich.map((item, i) => <li key={i}>
        <Award size={17} aria-hidden />
        <span>{item.ten}{item.tenHuyHieu && ` · Huy hiệu ${item.tenHuyHieu}`}</span>
        {item.diemThuong > 0 && <b>+{item.diemThuong} điểm</b>}
      </li>)}
    </ul>}
  </section>
}
