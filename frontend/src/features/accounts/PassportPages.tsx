import { lazy, Suspense, useState } from 'react'
import { ArrowRight, Award, BookImage, BookOpen, Compass, History, MapPin, Medal, PencilLine, Stamp, Target, Trophy } from 'lucide-react'
import { Link, useMatch, useNavigate } from 'react-router-dom'
import { api, upload } from '../../shared/api'
import { Avatar } from './Avatar'
import { vnDate } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { Empty, Feedback, LoadState, PageTitle, ProtectedPhoto, Status } from '../../shared/ui'
import { useSession } from './session'
import type { Role } from '../../shared/types'
import { Pager } from '../../shared/Pager'
import type { Community } from '../missions/community'
import { challengeUrl } from '../missions/challengeData'
import type { CheckInFootprints } from '../checkins/checkin-types'
import { level, levels, nextLevel, type Score } from './ranking'
import '../checkins/checkins.css'
import './passport.css'

const FootprintsMap = lazy(() => import('../checkins/CheckInFootprintsMap').then(m => ({ default: m.CheckInFootprintsMap })))
const count = new Intl.NumberFormat('vi-VN')

type Passport = {
  thanhTich: Score | null; tongDiSan: number; tongKhoanhKhac: number; tongDongGop: number;
  daDen: { diSanId: number; ten: string; slug?: string; lanCuoiUtc: string }[];
  khoanhKhac: { nhatKyId: number; hanhTrinhId: number; tieuDe: string; ngayGhi: string; anhBiaPath?: string }[];
  dongGop: { dongGopId: number; tieuDe: string; trangThai: string }[];
}
const names: Record<Role,string> = { THANH_VIEN: 'Thành viên', QUAN_TRI: 'Quản trị viên', KIEM_DUYET_VAN_HOA: 'Cán bộ văn hóa', DOI_TAC: 'Đối tác' }

export function ProfilePage() {
  return useMatch('/ho-chieu') ? <PassportPage /> : <AccountProfile />
}

function AccountProfile() {
  const { profile, refresh } = useSession()
  const result = useResource<Passport>('/tai-khoan/ho-chieu')
  const community = useResource<Community>('/cong-dong')
  const data = result.data, action = useAction()
  const score = community.data ?? data?.thanhTich
  if (!profile) return null
  return <>
    <PageTitle eyebrow="HỘ CHIẾU DI SẢN" title="Hồ sơ của tôi" text="Xem lại những nơi đã đến và những điều bạn đã ghi lại." />
    <section className="passport-cover"><div className="profile-identity"><Avatar path={profile.anhDaiDienPath} name={profile.hoTen} />
      <div><h2>{profile.hoTen}</h2><p>{profile.email}</p><div className="chips">{profile.vaiTro.map(r => <span className="badge" key={r}>{names[r]}</span>)}</div></div></div>
      <div className="inline"><Link className="button primary" to="/ho-chieu"><Stamp size={17} /> Hộ chiếu của tôi</Link>
        <Link className="button outline" to="/bang-xep-hang"><Trophy size={17} /> Bảng xếp hạng</Link></div></section>
    <details className="record"><summary>Thông tin phân quyền</summary><p>Mã tài khoản: <strong>#{profile.nguoiDungId}</strong></p><p>Firebase UID của bạn: <code style={{overflowWrap:'anywhere'}}>{profile.firebaseUid}</code></p><p>Người quản lý dùng mã này khi cấp quyền. Không gửi mật khẩu hoặc mã xác minh.</p></details>
    <LoadState {...result} retry={result.reload} />
    {data && <div className="metric-grid">
      <div className="surface"><Trophy size={21} /><strong>{count.format(score?.diem ?? 0)}</strong><small>Điểm · {score?.hang ? 'Hạng ' + score.hang : 'Chưa có hạng'}</small></div>
      <div className="surface"><MapPin size={21} /><strong>{data.tongDiSan}</strong><small>Di sản đã đến</small></div>
      <div className="surface"><BookImage size={21} /><strong>{data.tongKhoanhKhac}</strong><small>Khoảnh khắc</small></div>
      <div className="surface"><PencilLine size={21} /><strong>{data.tongDongGop}</strong><small>Đóng góp</small></div>
    </div>}
    <div className="detail-columns"><section className="surface"><h2>Thiết lập hồ sơ</h2>
      <form key={profile.nguoiDungId} className="form-stack" onSubmit={e => {
        e.preventDefault(); const form = e.currentTarget, f = new FormData(form)
        void action.run(async () => {
          const file = f.get('avatar')
          let path = f.has('remove') ? null : profile.anhDaiDienPath ?? null
          if (file instanceof File && file.size) {
            if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.')
            path = await upload(file)
          }
          await api('/tai-khoan/toi', 'PUT', { hoTen: f.get('name'), anhDaiDienPath: path, choPhepCaNhanHoa: f.has('personalize') })
          const input = form.elements.namedItem('avatar')
          if (input instanceof HTMLInputElement) input.value = ''
          await refresh()
        }, 'Đã lưu hồ sơ.')
      }}><label>Tên hiển thị<input name="name" defaultValue={profile.hoTen} maxLength={120} required /></label>
        <label>Ảnh đại diện<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp" /><small>Ảnh có thể hiển thị trên bảng xếp hạng công khai.</small></label>
        {profile.anhDaiDienPath && <label className="check"><input type="checkbox" name="remove" /> Gỡ ảnh hiện tại</label>}
        <label className="check"><input type="checkbox" name="personalize" defaultChecked={profile.choPhepCaNhanHoa} /> Cá nhân hóa gợi ý</label>
        <button className="button primary" disabled={action.busy}>Lưu hồ sơ</button>
      </form><Feedback error={action.error} message={action.message} />
      {!profile.vaiTro.includes('DOI_TAC') && <Link className="text-link block" to="/dang-ky-doi-tac">Đăng ký đối tác địa phương</Link>}
    </section>
    {data && <section className="surface"><p className="eyebrow">{level(score?.diem ?? 0)}</p><h2>Dấu chân gần đây</h2>
      {!data.daDen.length && <Empty title="Chưa có điểm check-in." />}
      {data.daDen.map(x => <article className="record" key={x.diSanId}>
        {x.slug ? <Link className="text-link" to={'/di-san/' + x.slug}>{x.ten}</Link> : <strong>{x.ten}</strong>}<small>{vnDate(x.lanCuoiUtc)}</small>
      </article>)}
      <h2 className="block">Đóng góp gần đây</h2>{!data.dongGop.length && <p>Chưa gửi đóng góp nào.</p>}
      {data.dongGop.map(x => <div className="queue-row" key={x.dongGopId}><span>{x.tieuDe}</span><Status value={x.trangThai} /></div>)}
      <Link className="text-link block" to="/dong-gop">Mở trang đóng góp</Link>
    </section>}</div>
    {data && <RecentMemories data={data} />}
  </>
}

function RecentMemories({ data }: { data: Passport }) {
  return <section className="surface block"><div className="section-heading"><h2>Khoảnh khắc gần đây</h2><Link className="button outline" to="/so-tay">Mở sổ tay</Link></div>
      {!data.khoanhKhac.length && <Empty title="Chưa có khoảnh khắc trong sổ tay." />}
      <div className="cards three">{data.khoanhKhac.map(x => <article className="memory-card" key={x.nhatKyId}>
        {x.anhBiaPath && !x.anhBiaPath.startsWith('demo/') && <ProtectedPhoto path={x.anhBiaPath} alt={x.tieuDe} />}
        <Link className="text-link" to={'/so-tay?hanhTrinhId=' + x.hanhTrinhId + '&nhatKyId=' + x.nhatKyId}>{x.tieuDe}</Link><small>{x.ngayGhi.split('-').reverse().join('/')}</small>
      </article>)}</div>
    </section>
}

type PointEntry = {
  loai: string; nguonId: number; lyDo: string; diem: number; lucUtc: string
  thuHoiLucUtc: string | null; lyDoThuHoi: string | null
}
type PointHistory = { muc: PointEntry[]; tong: number; kichThuoc: number }
type Badge = { huyHieuId: number; ten: string; nhanLucUtc?: string }

function HistoryPanel() {
  const [page, setPage] = useState(1)
  const result = useResource<PointHistory>('/cong-dong/lich-su?trang=' + page)
  const history = result.data
  return <section className="passport-panel" id="lich-su-diem" aria-labelledby="points-title">
    <div className="passport-heading">
      <h2 id="points-title"><History /> Lịch sử điểm</h2>
      {history && <small>{count.format(history.tong)} hoạt động</small>}
    </div>
    <LoadState {...result} retry={result.reload} />
    {history && <>
      {!history.muc.length && <Empty title="Chưa có hoạt động tích điểm."><Link className="text-link" to="/nhiem-vu">Tìm thử thách phù hợp</Link></Empty>}
      <ol className="passport-history">
        {history.muc.map(item => <li key={`${item.loai}-${item.nguonId}-${item.lucUtc}`}>
          <div><strong>{item.lyDo}</strong><small><time dateTime={item.lucUtc}>{vnDate(item.lucUtc)}</time></small>
            {item.thuHoiLucUtc && <small className="passport-revoked">Đã thu hồi ngày {vnDate(item.thuHoiLucUtc)}{item.lyDoThuHoi && ` · ${item.lyDoThuHoi}`}</small>}
          </div>
          <strong className="passport-delta">{item.thuHoiLucUtc ? <s>{count.format(item.diem)} điểm</s> : `${item.diem > 0 ? '+' : ''}${count.format(item.diem)} điểm`}</strong>
        </li>)}
      </ol>
      <Pager page={page} total={history.tong} size={history.kichThuoc} change={setPage} label="Trang lịch sử điểm" />
    </>}
  </section>
}

function Badges({ community }: { community?: Community }) {
  const result = useResource<Badge[]>('/nhiem-vu/huy-hieu/toi')
  const awards = community?.thuThach.flatMap(item => item.hoanThanhLucUtc && item.tenHuyHieu
    ? [{ key: 'challenge-' + item.thuThachId, title: item.tenHuyHieu, date: item.hoanThanhLucUtc, source: item.ten, icon: Award }] : []) ?? []
  const legacy = result.data?.map(item => ({ key: 'mission-' + item.huyHieuId, title: item.ten, date: item.nhanLucUtc, source: 'Thử thách di sản', icon: Medal })) ?? []
  const badges = [...awards, ...legacy]
  return <section className="passport-panel" aria-labelledby="badges-title">
    <div className="passport-heading"><h2 id="badges-title"><Award /> Bộ sưu tập huy hiệu</h2></div>
    <LoadState {...result} retry={result.reload} />
    {community && result.data && !badges.length && <Empty title="Chưa có huy hiệu nào."><Link className="text-link" to="/nhiem-vu">Chọn thử thách để nhận huy hiệu</Link></Empty>}
    <div className="passport-badges">
      {badges.map(({ key, title, date, source, icon: Icon }) => <article key={key}>
        <span className="passport-seal"><Icon size={32} strokeWidth={1.5} /></span>
        <strong>{title}</strong><small>{source}{date && ` · ${vnDate(date)}`}</small>
      </article>)}
    </div>
  </section>
}

function Challenges({ community }: { community: Community }) {
  const active = community.thuThach.filter(item => !item.hoanThanhLucUtc)
    .sort((a, b) => b.soDaDat / Math.max(1, b.mucTieu) - a.soDaDat / Math.max(1, a.mucTieu))
  return <section className="passport-panel" aria-labelledby="challenges-title">
    <div className="passport-heading"><h2 id="challenges-title"><Target /> Thử thách của tôi</h2>
      <small>{count.format(community.soHoanThanh)} đã hoàn thành</small></div>
    {!active.length && <p>{community.thuThach.length ? 'Bạn đã hoàn thành tất cả thử thách hiện có!' : 'Hiện chưa có thử thách mới.'}</p>}
    {active.slice(0, 3).map(item => <Link key={item.thuThachId} className="passport-challenge" to={challengeUrl(item)}>
      <strong>{item.ten}</strong><span>{count.format(item.soDaDat)} / {count.format(item.mucTieu)}</span>
      <progress aria-label={item.ten} value={item.soDaDat} max={Math.max(1, item.mucTieu)} />
      {item.tenHuyHieu && <small><Award size={15} /> {item.tenHuyHieu}</small>}
    </Link>)}
    <Link className="text-link" to="/nhiem-vu">Xem tất cả thử thách <ArrowRight size={16} /></Link>
  </section>
}

function PassportMap() {
  const navigate = useNavigate()
  const result = useResource<CheckInFootprints>('/check-in/dau-chan')
  return <section id="ban-do-dau-chan" aria-labelledby="map-title">
    <div className="passport-heading"><h2 id="map-title"><MapPin /> Bản đồ dấu chân</h2>
      <Link className="text-link" to="/check-in">Check-in tại di sản <ArrowRight size={16} /></Link></div>
    <LoadState {...result} retry={result.reload} />
    {result.data && <div className="ci-page"><Suspense fallback={<LoadState loading />}>
      <FootprintsMap footprints={result.data} onStartCheckIn={() => navigate('/check-in')} />
    </Suspense></div>}
  </section>
}

function LevelProgress({ community }: { community: Community }) {
  const { diem: points, hang: rank } = community
  const next = nextLevel(points)
  const goal = next ?? levels[levels.length - 1].points
  return <div className="passport-level">
    <div className="passport-score"><strong>{count.format(points)} <span>điểm di sản</span></strong>
      <Link to="/bang-xep-hang"><Trophy size={16} /> {rank ? `Hạng ${count.format(rank)}` : 'Chưa có hạng'} <ArrowRight size={15} /></Link></div>
    <progress aria-label="Tiến độ cấp bậc" value={points} max={goal} />
    <p>{next ? <>Còn <strong>{count.format(next - points)} điểm</strong> để trở thành <strong>{level(next)}</strong>.</> : 'Bạn đã đạt cấp bậc cao nhất!'}</p>
    <a href="#lich-su-diem">Xem lịch sử điểm</a>
  </div>
}

function PassportStats({ community }: { community: Community }) {
  const stats = [
    { label: 'Di sản đã đến', value: community.soDiSan, icon: Stamp },
    { label: 'Tỉnh, thành', value: community.soTinh, icon: MapPin },
    { label: 'Bài kiến thức', value: community.soBai, icon: BookOpen },
    { label: 'Trải nghiệm', value: community.soTraiNghiem, icon: Compass },
    { label: 'Đóng góp', value: community.soDongGop, icon: PencilLine },
    { label: 'Huy hiệu', value: community.soHuyHieu, icon: Award },
  ]
  return <dl className="passport-stats">
    {stats.map(({ label, value, icon: Icon }) => <div key={label}><dt><Icon size={20} />{label}</dt><dd>{count.format(value)}</dd></div>)}
  </dl>
}

export function PassportPage() {
  const { profile } = useSession()
  const passport = useResource<Passport>(profile ? '/tai-khoan/ho-chieu' : null)
  const result = useResource<Community>(profile ? '/cong-dong' : null)
  const community = result.data
  if (!profile) return null
  return <div className="passport-hub">
    <header className="passport-book">
      <div>
        <h1><Stamp size={18} /> Hộ chiếu di sản</h1>
        <div className="passport-owner">
          <Avatar path={profile.anhDaiDienPath} name={profile.hoTen} />
          <div><h2>{profile.hoTen}</h2>{community && <p>{level(community.diem)}</p>}</div>
        </div>
        <div className="passport-links"><Link to="/tai-khoan">Hồ sơ của tôi</Link><Link to="/nhiem-vu">Thử thách <ArrowRight size={15} /></Link></div>
      </div>
      {community && <LevelProgress community={community} />}
    </header>
    <LoadState {...result} retry={result.reload} />
    {community && <PassportStats community={community} />}
    <div className="passport-columns">
      {community && <Challenges community={community} />}
      <Badges community={community} />
    </div>
    <HistoryPanel />
    <PassportMap />
    <LoadState {...passport} retry={passport.reload} />
    {passport.data && <RecentMemories data={passport.data} />}
  </div>
}
