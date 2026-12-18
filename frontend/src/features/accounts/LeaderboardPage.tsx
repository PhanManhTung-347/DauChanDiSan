import { useRef } from 'react'
import { ArrowDown, Crown, Medal, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { mediaUrl } from '../../shared/api'
import { useResource } from '../../shared/hooks'
import { Empty, LoadState } from '../../shared/ui'
import { level } from './ranking'
import type { Leader } from './ranking'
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

function Podium({ leaders, currentId }: { leaders: Leader[]; currentId?: number }) {
  return <section className="ranking-honors" aria-labelledby="ranking-podium-title">
    <div className="ranking-section-head">
      <div><p className="ranking-kicker"><Medal size={15} aria-hidden="true" /> TOP 3 HẠNG</p><h2 id="ranking-podium-title">Bục vinh danh</h2></div>
      <p>Thành viên bằng điểm đứng chung một bục.</p>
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
              <p className="ranking-tier-score"><strong>{count.format(leader.diem)}</strong> điểm{tied && <span> / người</span>}</p>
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

export function LeaderboardPage() {
  const result = useResource<Leader[]>('/bang-xep-hang')
  const { profile } = useSession()
  const tableHeading = useRef<HTMLHeadingElement>(null)
  const leaders = result.data ?? []
  function viewScores() {
    tableHeading.current?.focus({ preventScroll: true })
    tableHeading.current?.scrollIntoView({ block: 'start' })
  }

  return <div className="heritage-ranking">
    <header className="ranking-hero">
      <div className="ranking-hero-copy">
        <p className="ranking-kicker"><Trophy size={16} aria-hidden="true" /> CỘNG ĐỒNG KHÁM PHÁ</p>
        <h1>Bảng xếp hạng di sản</h1>
        <p>Vinh danh những thành viên tích lũy điểm qua các bài kiểm tra di sản.</p>
        {leaders.length > 0 && <button className="button ranking-jump" type="button" onClick={viewScores}>Xem bảng điểm <ArrowDown size={16} aria-hidden="true" /></button>}
      </div>
      <div className="ranking-hero-seal" aria-hidden="true"><Trophy strokeWidth={1.35} /></div>
    </header>
    <LoadState {...result} retry={result.reload} />
    {result.data?.length === 0 && <Empty title="Chưa có thành viên nhận điểm.">
      <Link className="text-link" to="/kham-pha">Khám phá câu chuyện đầu tiên</Link>
    </Empty>}
    {leaders.length > 0 && <>
      <Podium leaders={leaders} currentId={profile?.nguoiDungId} />
      <section className="ranking-all" aria-labelledby="ranking-scores-title">
        <div className="ranking-section-head">
          <div><p className="ranking-kicker">ĐIỂM TÍCH LŨY</p><h2 id="ranking-scores-title" tabIndex={-1} ref={tableHeading}>Bảng điểm cộng đồng</h2></div>
          <p>Hiển thị {count.format(leaders.length)} thành viên</p>
        </div>
        <table className="ranking-table" aria-labelledby="ranking-scores-title">
          <thead><tr><th scope="col">Hạng</th><th scope="col">Thành viên</th><th scope="col">Điểm</th></tr></thead>
          <tbody>{leaders.map(leader => {
            const current = leader.nguoiDungId === profile?.nguoiDungId
            return <tr key={leader.nguoiDungId} className={current ? 'ranking-current' : undefined}>
              <td><span className={`ranking-position ranking-position-${leader.hang}`}>{String(leader.hang).padStart(2, '0')}</span></td>
              <th scope="row"><div className="ranking-person"><LeaderAvatar leader={leader} />
                <div><strong>{leader.hoTen}</strong>{current && <span className="ranking-you">Bạn</span>}
                  <small>{level(leader.diem)} · {count.format(leader.soBai)} di sản</small></div>
              </div></th>
              <td className="ranking-points">{count.format(leader.diem)} <span>điểm</span></td>
            </tr>
          })}</tbody>
        </table>
      </section>
    </>}
  </div>
}
