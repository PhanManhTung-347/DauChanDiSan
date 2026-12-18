import { useRef, useState } from 'react'
import { BadgeCheck, ChevronDown, Images, MessageCircle, Star } from 'lucide-react'
import { mediaUrl } from '../../shared/api'
import { useResource } from '../../shared/hooks'
import { LoadState, MediaGallery } from '../../shared/ui'
import { vnDateTime } from './bookingModel'
import type { PublicReview } from './reviewModel'
import './reviews.css'

type Group = { soSao: number; soLuong: number; coMedia: number }
type AuthorReview = PublicReview & { anhDaiDienPath?: string | null }
const ratings = [5, 4, 3, 2, 1]

function Stars({ value }: { value: number }) {
  return <span className="rv-stars" role="img" aria-label={`${value.toFixed(1)} trên 5 sao`}>
    {ratings.map(n => <Star key={n} size={17} fill="currentColor" strokeWidth={1} />)}
    <span style={{width: `${value * 20}%`}}>{ratings.map(n => <Star key={n} size={17} fill="currentColor" strokeWidth={1} />)}</span>
  </span>
}

function Portrait({ person }: { person: AuthorReview }) {
  const name = person.tenNguoiViet.trim().split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase()
  const path = person.anhDaiDienPath
  return <span className="rv-portrait" aria-hidden="true">{name}
    {path && !path.startsWith('demo/') && <img src={mediaUrl(path)} alt="" loading="lazy" onError={e => { e.currentTarget.hidden = true }} />}
  </span>
}

// Group exact repeats on the page, but preserve every author, timestamp and vote.
function threads(rows: AuthorReview[]) {
  const groups: AuthorReview[][] = []
  const seen = new Map<string, AuthorReview[]>()
  for (const row of rows) {
    const key = `${row.soSao}:${row.noiDung}`
    const groupable = row.noiDung && !row.anhPath && !row.videoPath
    const group = groupable && seen.get(key)
    if (group) group.push(row)
    else {
      const item = [row]
      groups.push(item)
      if (groupable) seen.set(key, item)
    }
  }
  return groups
}

function Comment({ group }: { group: AuthorReview[] }) {
  const r = group[0]
  return <article className="rv-comment">
    <header><Portrait person={r} />
      <div><strong>{r.tenNguoiViet}</strong><small>{vnDateTime(r.taoLucUtc)}</small></div>
      <Stars value={r.soSao} />
    </header>
    {r.noiDung && <p>{r.noiDung}</p>}
    <MediaGallery title={'Tệp đính kèm của ' + r.tenNguoiViet} items={[{ anhPath: r.anhPath ?? undefined }, { videoPath: r.videoPath ?? undefined }]} />
    {group.length > 1 && <details className="rv-same">
      <summary><span>{group.slice(1, 4).map((person, i) => <Portrait key={i} person={person} />)}</span>
        {group.length - 1} người khác có cùng nhận xét <ChevronDown size={15} /></summary>
      {group.slice(1).map((person, i) => <div key={i}><Portrait person={person} /><div>{person.tenNguoiViet}<small>{vnDateTime(person.taoLucUtc)}</small></div><Stars value={person.soSao} /></div>)}
    </details>}
  </article>
}

export function ReviewWall({ endpoint }: { endpoint: string }) {
  const [page, setPage] = useState(1)
  const [score, setScore] = useState(0)
  const [media, setMedia] = useState(false)
  const [oldest, setOldest] = useState(false)
  const feed = useRef<HTMLDivElement>(null)
  const summary = useResource<Group[]>(`${endpoint}/tong-quan`)
  const list = useResource<AuthorReview[]>(`${endpoint}?trang=${page}${score ? '&sao=' + score : ''}&coMedia=${media}&cuNhat=${oldest}`)
  const groups = summary.data ?? []
  const total = groups.reduce((n, row) => n + row.soLuong, 0)
  const average = total ? groups.reduce((n, row) => n + row.soSao * row.soLuong, 0) / total : 0
  const filtered = groups.filter(row => !score || row.soSao === score).reduce((n, row) => n + (media ? row.coMedia : row.soLuong), 0)
  const reset = () => { setPage(1); setScore(0); setMedia(false) }
  const move = (next: number) => { setPage(next); feed.current?.scrollIntoView({ block: 'start' }) }
  return <>
    <LoadState {...summary} retry={summary.reload} />
    {summary.data && !total && <div className="rv-empty"><MessageCircle size={30} /><h3>Chưa có đánh giá công khai</h3><p>Sau khi tham gia, bạn có thể chia sẻ điều mình thích hoặc góp ý cho lần sau.</p></div>}
    {(total > 0 || summary.error) && <div className="rv-layout">
      <aside className="rv-summary">
        {total > 0 && <><div className="rv-score">
          <strong>{average.toLocaleString('vi-VN', {minimumFractionDigits:1,maximumFractionDigits:1})}<small> / 5</small></strong>
          <Stars value={average} /><p>{total} đánh giá</p></div>
          <div className="rv-bars" aria-label="Lọc theo số sao">{ratings.map(n => {
            const count = groups.find(g => g.soSao === n)?.soLuong ?? 0
            return <button key={n} type="button" disabled={!count} aria-label={`${n} sao: ${count} đánh giá`} aria-pressed={score === n}
              onClick={() => {setScore(score === n ? 0 : n); setPage(1)}}>
              {n} <Star size={13} fill="currentColor" /><span><i style={{width: `${count * 100 / total}%`}} /></span>{count}
            </button>
          })}</div></>}
        <p className="rv-verified"><BadgeCheck size={17} />Chỉ người có vé đã tham gia mới được đánh giá.</p>
      </aside>
      <div className="rv-feed" ref={feed}>
        <div className="rv-tools">
          <button type="button" aria-pressed={!score && !media} onClick={reset}>Tất cả</button>
          {!!score && <button type="button" aria-pressed="true" onClick={() => {setScore(0); setPage(1)}}>{score} sao ×</button>}
          <button type="button" aria-pressed={media} onClick={() => {setMedia(!media); setPage(1)}}><Images size={15} /> Có ảnh hoặc video</button>
          <select aria-label="Sắp xếp đánh giá" value={oldest ? 'old' : 'new'} onChange={e => {setOldest(e.target.value === 'old'); setPage(1)}}>
            <option value="new">Mới nhất</option><option value="old">Cũ nhất</option>
          </select>
        </div>
        <LoadState {...list} retry={list.reload} />
        {list.data && !list.data.length && <p className="rv-none" role="status">Không có đánh giá phù hợp. <button type="button" onClick={reset}>Xem tất cả</button></p>}
        {list.data && threads(list.data).map(group => <Comment key={`${group[0].tenNguoiViet}:${group[0].taoLucUtc}:${group[0].soSao}:${group[0].noiDung}`} group={group} />)}
        {(page > 1 || filtered > 20 || (summary.error && list.data?.length === 20)) && <div className="pager">
          <button className="button outline" disabled={page <= 1} onClick={() => move(page - 1)}>Trang trước</button><span>Trang {page}</span>
          <button className="button outline" disabled={page >= 5000 || (summary.data ? page * 20 >= filtered : list.data?.length !== 20)} onClick={() => move(page + 1)}>Trang sau</button></div>}
      </div>
    </div>}
  </>
}
