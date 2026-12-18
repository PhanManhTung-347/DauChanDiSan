import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, BookOpen, Check, Copy, Info, PenLine, RotateCcw, Route, Sparkles, ThumbsDown, ThumbsUp, Wallet } from 'lucide-react'
import { api, errorText } from '../../shared/api'
import { money, vnDate } from '../../shared/format'
import { Cover, Feedback } from '../../shared/ui'
import { ProposalSave } from './ProposalSave'
import { addDays, parseProposal, type Proposal } from './proposal'
import type { Costs, Message, ReferenceCard } from './useAssistant'

const kinds = {
  place: 'Di sản', activity: 'Trải nghiệm', service: 'Dịch vụ', mission: 'Nhiệm vụ',
  challenge: 'Thử thách', trip: 'Hành trình', help: 'Hướng dẫn',
}
const costLabels = { tickets: 'Vé tham quan', activities: 'Trải nghiệm', food: 'Ăn uống', lodging: 'Lưu trú', transport: 'Di chuyển' }
const amount = (value?: number | null) => value == null ? 'Chưa có giá' : value.toLocaleString('vi-VN') + ' đ'

function Breakdown({ costs }: { costs: Costs }) {
  const { total, budget, unknown } = costs
  const over = total != null && budget != null && total > budget
  return <section className="ta-costs">
    <h3><Wallet size={18} /> Chi phí dự kiến</h3>
    <dl>
      {(Object.keys(costLabels) as (keyof typeof costLabels)[]).map(k => <div key={k}>
        <dt>{costLabels[k]}</dt><dd>{amount(costs[k])}</dd>
      </div>)}
      <div className="ta-total"><dt>{unknown ? 'Tạm tính' : 'Tổng dự kiến'}</dt><dd>{amount(total)}</dd></div>
      {budget != null && <div><dt>Ngân sách</dt><dd>{amount(budget)}</dd></div>}
      {over && <div className="ta-over"><dt>Vượt ngân sách</dt><dd>{amount(total - budget)}</dd></div>}
    </dl>
    {unknown && <small>Chưa bao gồm các khoản chưa có giá. Chi phí thực tế có thể cao hơn.</small>}
  </section>
}

function Reference({ url, children, onOpen }: { url?: string; children: ReactNode; onOpen?: () => void }) {
  if (url && /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?)?(?:[?#][^\s\\]*)?$/i.test(url)) {
    return <Link to={url} onClick={onOpen}>{children}<ArrowUpRight size={15} /></Link>
  }
  if (url && /^https?:\/\/[^\s\\]+$/i.test(url)) {
    return <a href={url} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={15} /></a>
  }
  return <span>{children}</span>
}

function Card({ card, onOpen }: { card: ReferenceCard; onOpen?: () => void }) {
  const { kind, name, image, url, price, distanceKm, description } = card
  const slug = url?.split(/[?#]/)[0].split('/').at(-1) ?? ''
  return <li><Reference url={url} onOpen={onOpen}>
    <span className="ta-thumb"><Cover path={image} slug={slug} alt="" /></span>
    <span className="ta-caption"><small>{kinds[kind] ?? 'Tham khảo'}{distanceKm != null && ` · ≈ ${distanceKm.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} km`}</small>
      <strong>{name}</strong>{description && <span>{description}</span>}
      {price != null && <b>{money(price)}</b>}
    </span>
  </Reference></li>
}

type Point = { ngay: number; gio?: string; ghiChu?: string; diSanId?: number; traiNghiemId?: number; dichVuId?: number }
function Timeline({ text, plan, cards, boSungWarnings }: {
  text: string; plan: Proposal | null; cards: ReferenceCard[]; boSungWarnings?: boolean
}) {
  // Retain details (including empty slots) from both the original and edited schedules.
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const blocks: ReactNode[] = []
  let day = 0
  let timed = false
  function heading(n: number, suffix = '') {
    day = n
    const date = plan?.ngayKhoiHanh && !suffix && addDays(plan.ngayKhoiHanh, n - 1)
    blocks.push(<h3 className="ta-day" key={blocks.length}><span>Ngày {day}</span>{suffix || (date && vnDate(date))}</h3>)
  }
  function stop(time: string, title: string) {
    timed = true
    blocks.push(<div key={blocks.length} className="ta-stop"><time>{time}</time><span>{title}</span></div>)
  }
  for (const line of lines) {
    if (boSungWarnings && /^Lưu ý:\s/.test(line)) continue
    const match = line.match(/^Ngày\s+(\d+)(?:\s*[·:—–-]\s*|\s+|$)(.*)$/i)
    const entry = (match?.[2] ?? line).match(/^(\d{1,2}:\d\d(?:\s*[-–]\s*\d{1,2}:\d\d)?)\s*[·:—–-]?\s+(.+)$/)
    if (match && (entry || !match[2] || /^\d{1,2}\//.test(match[2]))) {
      const n = Number(match[1])
      if (n !== day) heading(n, entry ? '' : match[2])
      if (!entry) continue
    }
    if (entry) stop(entry[1], entry[2])
    else blocks.push(<p key={blocks.length}>{line}</p>)
  }
  if (plan && !timed) {
    for (const point of plan.diem as Point[]) {
      if (point.ngay !== day) heading(point.ngay)
      const card = cards.find(c => (c.kind === 'place' && c.id === point.diSanId) ||
        (c.kind === 'activity' && c.id === point.traiNghiemId) || (c.kind === 'service' && c.id === point.dichVuId))
      stop(typeof point.gio === 'string' ? point.gio.slice(0, 5) : '—', card?.name || point.ghiChu || 'Điểm dừng')
    }
  }
  return <div className="ta-answer">{blocks}</div>
}

export function AssistantReply({ message, title, question, latest, editable, onDraft, onOpen, savedId, onSaved }: {
  message: Message; title: string; question?: string; latest: boolean; editable: boolean; onDraft: (text: string) => void
  onOpen?: () => void; savedId?: number; onSaved: (id: number) => void
}) {
  const { tinNhanAiId, noiDung, deXuatHanhTrinhJson, boSung, nguon } = message
  const plan = deXuatHanhTrinhJson ? parseProposal(deXuatHanhTrinhJson) : null
  const cards = boSung?.cards ?? []
  const [rating, setRating] = useState<boolean>()
  const [ratingBusy, setRatingBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const vote = rating ?? boSung?.feedback

  async function rate(huuIch: boolean) {
    if (ratingBusy || vote === huuIch) return
    setRatingBusy(true); setError('')
    try {
      await api(`/ai/tin-nhan/${tinNhanAiId}/phan-hoi`, 'PUT', { huuIch })
      setRating(huuIch)
    } catch (err) { setError(errorText(err)) }
    finally { setRatingBusy(false) }
  }
  async function copy() {
    setError('')
    try {
      await navigator.clipboard.writeText(noiDung)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch { setError('Không sao chép được. Hãy chọn nội dung và sao chép thủ công.') }
  }
  return <article className="ta-reply">
    <strong className="ta-byline"><Sparkles size={16} /> Trợ lý hành trình</strong>
    <Timeline text={noiDung} plan={plan} cards={cards} boSungWarnings={!!boSung?.warnings?.length} />
    {boSung?.costs && <Breakdown costs={boSung.costs} />}
    {boSung?.warnings?.map((notice, i) => <p className="ta-warning" key={i}><Info size={16} />{notice}</p>)}
    {!!cards.length && <ul className="ta-refs" aria-label="Thông tin tham khảo">
      {cards.map((card, i) => <Card key={i} card={card} onOpen={onOpen} />)}
    </ul>}
    {!!nguon?.length && <details className="ta-sources">
      <summary><BookOpen size={16} /> Nguồn tham khảo ({nguon.length})</summary>
      <ul>{nguon.map((s, i) => <li key={i}><Reference url={s.urlKhiTrich} onOpen={onOpen}>{s.tieuDeKhiTrich}</Reference></li>)}</ul>
    </details>}
    {deXuatHanhTrinhJson && (plan ? <details className="ta-proposal" open={!!savedId}>
      <summary><Route size={18} /> {savedId ? 'Đã lưu lịch trình' : 'Lưu lịch trình này'}</summary>
      <ProposalSave plan={plan} messageId={tinNhanAiId} title={title} savedId={savedId} onOpen={onOpen} onSaved={onSaved} />
    </details> : <Feedback error="Đề xuất cũ không có lịch hợp lệ để lưu." />)}
    <div className="ta-tools">
      <button type="button" onClick={() => void copy()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Đã chép' : 'Sao chép'}</button>
      {question && editable && <button type="button" onClick={() => onDraft(question)}><RotateCcw size={15} /> Hỏi lại</button>}
      {latest && plan && editable && <button type="button" onClick={() => onDraft('Sửa lịch trình: ')}><PenLine size={15} /> Sửa lịch</button>}
      <span role="group" aria-label="Đánh giá câu trả lời">
        <button type="button" title="Hữu ích" aria-label="Hữu ích" aria-pressed={vote === true} disabled={ratingBusy} onClick={() => void rate(true)}><ThumbsUp size={16} /></button>
        <button type="button" title="Chưa hữu ích" aria-label="Chưa hữu ích" aria-pressed={vote === false} disabled={ratingBusy} onClick={() => void rate(false)}><ThumbsDown size={16} /></button>
      </span>
    </div>
    <Feedback error={error} />
    {latest && editable && !!boSung?.suggestions?.length && <div className="ta-chips">{boSung.suggestions.map((s, i) =>
      <button key={i} type="button" onClick={() => onDraft(s)}>{s}</button>)}</div>}
  </article>
}
