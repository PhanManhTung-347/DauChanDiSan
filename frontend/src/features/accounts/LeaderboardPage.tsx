import { ArrowDown, ArrowRight, BookOpen, Compass, Crown, HandHeart, Medal, Stamp, Trophy } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { mediaUrl } from '../../shared/api'
import { useResource } from '../../shared/hooks'
import { Empty, LoadState } from '../../shared/ui'
import { categories, level, periods, rankingFilters, type Leader, type Ranking } from './ranking'
import { useSession } from './session'
import './leaderboard.css'

const podium = [
  { rank: 1, metal: 'gold', label: 'Vàng', icon: Crown },
  { rank: 2, metal: 'silver', label: 'Bạc', icon: Medal },
  { rank: 3, metal: 'bronze', label: 'Đồng', icon: Medal },
]
const count = new Intl.NumberFormat('vi-VN')

function LeaderAvatar({ leader }: { leader: Leader }) {
  const initials = leader.hoTen.trim().split(/\s+/).slice(-2).map(part => Array.from(part)[0] ?? '').join('').toLocaleUpperCase('vi-VN')
  const cover = leader.anhDaiDienPath
  return <span className="ranking-avatar" aria-hidden="true">
    {initials || '—'}
    {cover && !cover.startsWith('demo/') && <img key={cover} src={mediaUrl(cover)} alt="" onError={e => { e.currentTarget.hidden = true }} />}
  </span>
}

function Podium({ leaders, currentId, unit }: { leaders: Leader[]; currentId?: number; unit: string }) {
  return <section className="ranking-honors" aria-labelledby="ranking-podium-title">
    <div className="ranking-section-head">
      <div><p className="ranking-kicker"><Medal size={15} aria-hidden="true" /> TOP 3 HẠNG</p><h2 id="ranking-podium-title">Bục vinh danh</h2></div>
      <p>Thành viên có cùng thành tích đứng chung một bục.</p>
      <a className="text-link" href="#ranking-scores-title">Xem bảng thành tích <ArrowDown size={15} /></a>
    </div>
    <div className="ranking-podium">
      {podium.map(({ rank, metal, label, icon: RankIcon }) => {
        const members = leaders.filter(leader => leader.hang === rank)
        const leader = members[0]
        const tied = members.length > 1
        return <article className={`ranking-tier ranking-${metal}`} key={rank} aria-labelledby={`ranking-tier-${rank}`}>
          <div className="ranking-tier-main">
            <header className="ranking-tier-heading">
              <span className="ranking-medal"><RankIcon size={22} aria-hidden="true" /></span>
              <div><h3 id={`ranking-tier-${rank}`}>Hạng {rank}</h3><small>{label}</small></div>
            </header>
            {leader ? <div className="ranking-tier-result">
              <div className="ranking-portrait-stack">
                {members.slice(0, 3).map(member => <LeaderAvatar key={member.nguoiDungId} leader={member} />)}
                {members.length > 3 && <span className="ranking-avatar ranking-extra" aria-hidden="true">+{members.length - 3}</span>}
              </div>
              <strong className="ranking-tier-name">{tied ? `${count.format(members.length)} thành viên đồng hạng` : leader.hoTen}</strong>
              {!!currentId && members.some(member => member.nguoiDungId === currentId) && <span className="ranking-you">{tied ? 'Có bạn trong nhóm' : 'Bạn'}</span>}
              <p className="ranking-tier-score"><strong>{count.format(leader.giaTri)}</strong> {unit}{tied && <span> / người</span>}</p>
            </div> : <div className="ranking-tier-result ranking-tier-empty">
              <span className="ranking-empty-portrait">—</span><p>Chưa có thành viên</p>
            </div>}
          </div>
          <div className="ranking-tier-step" aria-hidden="true">0{rank}</div>
        </article>
      })}
    </div>
  </section>
}

const categoryIcons = { TONG_THE: Trophy, KHAM_PHA: Compass, KIEN_THUC: BookOpen, DONG_GOP: HandHeart }

export function LeaderboardPage() {
  const { profile } = useSession()
  return <RankingBoard key={profile?.nguoiDungId ?? 'guest'} member={!!profile} />
}

function RankingBoard({ member }: { member: boolean }) {
  const [params, setParams] = useSearchParams()
  const { category, period } = rankingFilters(params)
  const query = `loai=${category.key}&ky=${period.key}`
  const result = useResource<Ranking>('/cong-dong/xep-hang?' + query)
  const { top = [], toi: me, conThieu: gap, mau = [] } = result.data ?? {}
  const preview = top.length === 0 && mau.length > 0
  const leaders = preview ? mau : top
  const currentId = me?.nguoiDungId
  const unit = category.unit

  return <div className="heritage-ranking">
    <header className="ranking-hero">
      <div className="ranking-hero-copy">
        <p className="ranking-kicker"><Trophy size={16} aria-hidden="true" /> BẢNG XẾP HẠNG DI SẢN</p>
        <h1>Dấu chân cộng đồng</h1>
        <p>Gặp những người đang khám phá, tìm hiểu và góp phần gìn giữ di sản Việt Nam.</p>
        <div className="ranking-actions">
          <Link className="button ranking-jump" to="/nhiem-vu">Khám phá thử thách <ArrowRight size={16} /></Link>
          <Link className="button ranking-passport" to="/ho-chieu"><Stamp size={16} /> Hộ chiếu của tôi</Link>
        </div>
      </div>
      <div className="ranking-hero-seal" aria-hidden="true"><Trophy strokeWidth={1.35} /></div>
    </header>
    <div className="ranking-filters">
      <div role="group" aria-label="Hạng mục xếp hạng" className="ranking-categories">
        {categories.map(item => {
          const Icon = categoryIcons[item.key]
          return <button type="button" key={item.key} aria-pressed={category === item}
            onClick={() => setParams({ loai: item.key, ky: period.key })}><Icon size={17} />{item.label}</button>
        })}
      </div>
      <div role="group" aria-label="Kỳ xếp hạng" className="ranking-periods">
        {periods.map(item => <button type="button" key={item.key} aria-pressed={period === item}
          onClick={() => setParams({ loai: category.key, ky: item.key })}>{item.label}</button>)}
      </div>
      <p>{category.explanation}</p>
      <details style={{ gridColumn: '1/-1' }}><summary style={{ cursor: 'pointer', color: 'var(--wine)', fontWeight: 500 }}>Điểm di sản được tính thế nào?</summary>
        <p>Check-in GPS lần đầu tại mỗi di sản: +30. Tỉnh thành mới: +20. Vượt bài kiểm tra lần đầu tại mỗi di sản: +10.</p>
        <p>Trải nghiệm được đối tác xác nhận đã tham gia lần đầu: +40. Đóng góp được duyệt, không trùng: +25. Thử thách có thưởng: +20 đến +100.</p>
        <p>Đánh dấu thủ công, đặt vé, viết nhật ký và dữ liệu mô phỏng không được cộng điểm. Tuần bắt đầu từ thứ Hai, theo giờ Việt Nam.</p>
      </details>
    </div>
    <LoadState {...result} retry={result.reload} />
    {result.data && <div className="ranking-mine" role="status">
      {me ? <>
        <LeaderAvatar leader={me} />
        <div><small>Hạng của bạn · {category.label} · {period.label}</small>
          <strong>Hạng {count.format(me.hang)} · {count.format(me.giaTri)} {unit}</strong></div>
        {me.hang === 1 ? <p>Bạn đang dẫn đầu!</p> : gap != null && gap > 0 && <p>Còn <strong>{count.format(gap)} {unit}</strong> để bắt kịp hạng trên.</p>}
      </> : member ? <>
        <Compass size={24} /><p>Bạn chưa có hạng trong mục này.</p>
        <Link className="text-link" to={category.key === 'KHAM_PHA' ? '/check-in' : category.key === 'DONG_GOP' ? '/dong-gop' : '/nhiem-vu'}>Bắt đầu tham gia <ArrowRight size={15} /></Link>
      </> : <><Medal size={24} /><p>Đăng nhập để xem thứ hạng của bạn.</p>
        <Link className="text-link" to="/dang-nhap" state={{ from: '/bang-xep-hang?' + query }}>Đăng nhập <ArrowRight size={15} /></Link></>}
    </div>}
    {result.data && !leaders.length && <Empty title="Chưa có thành tích trong kỳ này.">
      {period.key !== 'TAT_CA' ? <button type="button" className="button outline" onClick={() => setParams({ loai: category.key, ky: 'TAT_CA' })}>Xem tất cả thời gian</button>
        : <Link className="text-link" to="/nhiem-vu">Khám phá thử thách đầu tiên</Link>}
    </Empty>}
    {leaders.length > 0 && <>
      {preview && <p className="ranking-preview"><strong>Bảng xếp hạng mẫu</strong> Kỳ này chưa có kết quả chính thức. Điểm mẫu không tính vào hộ chiếu hay phần thưởng.</p>}
      <Podium leaders={leaders} currentId={currentId} unit={unit} />
      <section className="ranking-all" aria-labelledby="ranking-scores-title">
        <div className="ranking-section-head">
          <div><p className="ranking-kicker">{category.label} · {period.label}</p><h2 id="ranking-scores-title" tabIndex={-1}>Bảng thành tích</h2></div>
          <p>{count.format(leaders.length)} {preview ? 'hồ sơ mẫu' : 'thành viên'}</p>
        </div>
        <table className="ranking-table" aria-labelledby="ranking-scores-title">
          <thead><tr><th scope="col">Hạng</th><th scope="col">Thành viên</th><th scope="col">Thành tích</th></tr></thead>
          <tbody>{leaders.map((leader, index) => {
            const current = leader.nguoiDungId === currentId
            const tied = leaders[index - 1]?.hang === leader.hang || leaders[index + 1]?.hang === leader.hang
            return <tr key={leader.nguoiDungId} className={current ? 'ranking-current' : undefined}>
              <td><span className={`ranking-position ranking-position-${leader.hang}`}>{String(leader.hang).padStart(2, '0')}</span></td>
              <th scope="row"><div className="ranking-person"><LeaderAvatar leader={leader} />
                <div><strong>{leader.hoTen}</strong>{current && <span className="ranking-you">Bạn</span>}
                  <small>{period.key === 'TAT_CA' && `${level(leader.diem)} · `}{count.format(leader.soDiSan)} di sản · {count.format(leader.soBai)} bài{tied && ' · Đồng hạng'}</small></div>
              </div></th>
              <td className="ranking-points">{count.format(leader.giaTri)} <span>{unit}</span></td>
            </tr>
          })}</tbody>
        </table>
      </section>
    </>}
  </div>
}
