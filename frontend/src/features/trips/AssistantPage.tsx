import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, CalendarRange, ChevronDown, Compass, History, Landmark, LoaderCircle, Map, MessageCircle, PenLine, Plus, Route, Send, Sparkles, Utensils, X } from 'lucide-react'
import { api, errorText } from '../../shared/api'
import { useResource } from '../../shared/hooks'
import { Feedback, LoadState } from '../../shared/ui'
import { today, vnDate } from '../../shared/format'
import { ProposalSave } from './ProposalSave'
import { parseProposal } from './proposal'
import './assistant.css'

type Chat = { hoiThoaiId: number; tieuDe: string; taoLucUtc: string; daLuuTru: boolean }
type Message = {
  tinNhanAiId: number; vai: string; noiDung: string; deXuatHanhTrinhJson?: string
  nguon: { tieuDeKhiTrich: string; urlKhiTrich?: string }[]
}
type Log = { hoiThoai: Chat; tinNhan: Message[] }
const suggestions = [
  { image: 'chua-thien-mu.jpg', icon: Route, label: 'Lập lịch trình', title: 'Huế trong 2 ngày', days: 2,
    question: 'Lên lịch trình khám phá Huế trong 2 ngày cho 2 người, ngân sách 3 triệu đồng.' },
  { image: 'cau-chua.webp', icon: Utensils, label: 'Ăn uống & lưu trú', title: 'Ăn ở đâu tại Hội An?', days: 1,
    question: 'Gợi ý quán ăn và chỗ ở tại Hội An kèm giá tham khảo.' },
  { image: 'thang-long.webp', icon: Landmark, label: 'Khám phá di sản', title: 'Di sản Hà Nội', days: 1,
    question: 'Hà Nội có những di sản nào? Giới thiệu ngắn gọn từng địa điểm.' },
]
const duration = /\b(\d{1,3})\s+ngày\b/i

function Reply({ message, title, savedId, onSaved }: {
  message: Message; title: string; savedId?: number; onSaved: (id: number) => void
}) {
  const proposal = message.deXuatHanhTrinhJson && parseProposal(message.deXuatHanhTrinhJson)
  return <article className="ta-reply">
    <strong className="ta-byline"><Sparkles size={16} /> Trợ lý hành trình</strong>
    {message.noiDung.split(/\r?\n/).map((line, i) => /^Ngày \d+$/.test(line)
      ? <h3 key={i}>{line}</h3> : line && <p key={i} className={/^\d\d:\d\d /.test(line) ? 'ta-timed' : undefined}>{line}</p>)}
    {message.nguon.length > 0 && <details className="ta-sources">
      <summary>Nguồn tham khảo ({message.nguon.length})</summary>
      <ul>{message.nguon.map(({ urlKhiTrich: url, tieuDeKhiTrich: text }, i) => <li key={i}>
        {url && /^\/(di-san|trai-nghiem)\/[a-z0-9-]+$/i.test(url) ? <Link to={url}>{text}</Link>
          : url && /^https?:\/\//i.test(url) ? <a href={url} target="_blank" rel="noreferrer">{text} <ArrowUpRight size={13} /></a> : text}
      </li>)}</ul>
    </details>}
    {message.deXuatHanhTrinhJson && <section className="ta-proposal">
      {proposal ? <>
        <h3><Route size={19} /> {savedId ? 'Đã lưu lịch trình' : 'Lưu lịch trình này'}</h3>
        <ProposalSave plan={proposal} messageId={message.tinNhanAiId} title={title} savedId={savedId} onSaved={onSaved} />
      </> : <Feedback error="Đề xuất cũ không có lịch hợp lệ để lưu." />}
    </section>}
  </article>
}

export default function AssistantPage() {
  const status = useResource<{ daCauHinh: boolean }>('/ai/trang-thai')
  const chats = useResource<Chat[]>('/ai/hoi-thoai')
  const [chat, setChat] = useState<number>()
  const log = useResource<Log>(chat ? '/ai/hoi-thoai/' + chat : null)
  const [saved, setSaved] = useState<Record<number, number>>({})
  const [historyOpen, setHistoryOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const [draft, setDraft] = useState('')
  const [customTitle, setCustomTitle] = useState('')
  const [naming, setNaming] = useState(false)
  const [departure, setDeparture] = useState(today)
  const [days, setDays] = useState(1)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const messages = log.data?.tinNhan
  const archived = log.data?.hoiThoai.daLuuTru
  const busy = !!pending
  const welcome = !busy && !messages?.length && !log.loading && !log.error && !archived
  const matching = chats.data?.filter(c => c.tieuDe.toLocaleLowerCase('vi').includes(filter.trim().toLocaleLowerCase('vi')))
  const canSend = !busy && !archived && !log.loading && !log.error && status.data?.daCauHinh && draft.trim()

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const box = thread.current
    if (!box) return
    const last = box.lastElementChild
    if (last instanceof HTMLElement) box.scrollTop = last.offsetTop - 12
  }, [messages, pending])

  function switchChat(id?: number) {
    if (busy) return
    setHistoryOpen(false)
    if (id && chat === id) return
    if (draft.trim() && !confirm('Bỏ câu hỏi chưa gửi để chuyển hội thoại?')) return
    setChat(id)
    setDraft(''); setCustomTitle(''); setNaming(false); setError('')
    setDays(1); setDeparture(today())
    if (!id) input.current?.focus()
  }

  async function send() {
    if (!canSend || request.current) return
    const question = draft.trim()
    const abort = new AbortController()
    request.current = abort
    setPending(question); setError('')
    let id = chat
    try {
      if (!id) {
        const created = await api<Chat>('/ai/hoi-thoai', 'POST', {
          tieuDe: customTitle.trim() || [...question].slice(0, 70).join(''),
        }, abort.signal)
        if (abort.signal.aborted) return
        id = created.hoiThoaiId
        chats.reload(); setFilter('')
      }
      await api(`/ai/hoi-thoai/${id}/tin-nhan`, 'POST', {
        cauHoi: question, soNgay: days, ngayKhoiHanh: departure || null,
      }, abort.signal)
      if (!abort.signal.aborted) {
        setDraft('')
        if (chat) log.reload()
        else setChat(id)
      }
    } catch (err) {
      if (!abort.signal.aborted) {
        setError(errorText(err))
        if (chat) log.reload()
        else if (id) setChat(id)
      }
    } finally {
      request.current = null
      if (!abort.signal.aborted) setPending('')
    }
  }

  return <div className="ta-page">
    <aside className={'ta-history' + (historyOpen ? ' is-open' : '')} aria-label="Lịch sử hội thoại">
      <button className="button primary ta-new" type="button" disabled={busy} onClick={() => switchChat()}><Plus size={18} /> Hội thoại mới</button>
      <button className="ta-toggle" type="button" aria-expanded={historyOpen} aria-controls="ta-recent" onClick={() => setHistoryOpen(!historyOpen)}><History size={17} /> Lịch sử <ChevronDown size={15} /></button>
      <div id="ta-recent">
        <h2><History size={16} /> Hội thoại gần đây</h2>
        <LoadState {...chats} retry={chats.reload} />
        {(filter || (chats.data?.length ?? 0) > 5) && <input type="search" aria-label="Tìm hội thoại" placeholder="Tìm hội thoại…" value={filter} onChange={e => setFilter(e.target.value)} />}
        {matching && !matching.length && <p>{filter ? 'Không tìm thấy hội thoại.' : 'Các cuộc trò chuyện sẽ xuất hiện ở đây sau khi bạn gửi câu hỏi.'}</p>}
        <div className="ta-list">{matching?.map(c => <button type="button" key={c.hoiThoaiId} disabled={busy} title={c.tieuDe}
          aria-current={chat === c.hoiThoaiId} onClick={() => switchChat(c.hoiThoaiId)}>
          <MessageCircle size={16} /><span>{c.tieuDe}<small>{vnDate(c.taoLucUtc.slice(0, 10))}{c.daLuuTru && ' · Đã lưu trữ'}</small></span>
        </button>)}</div>
      </div>
      <Link className="ta-trips" to="/hanh-trinh"><Map size={17} /> Hành trình của tôi <ArrowUpRight size={16} /></Link>
    </aside>
    <section className="ta-main">
      <header className="ta-top">
        <div className="ta-emblem"><Compass size={28} strokeWidth={1.5} /></div>
        <div><h1>Trợ lý hành trình</h1>
          {chat && log.data ? <p className="ta-topic">{log.data.hoiThoai.tieuDe}</p> : <p>Chọn một gợi ý hoặc nhập câu hỏi để bắt đầu.</p>}
        </div>
        {!chat && <button className="ta-name" type="button" title="Đặt tên hội thoại (không bắt buộc)" aria-label="Đặt tên hội thoại" aria-expanded={naming} onClick={() => setNaming(!naming)} disabled={busy}><PenLine size={16} /><span>Đặt tên</span></button>}
      </header>
      {!chat && naming && <label className="ta-naming">Tên hội thoại (không bắt buộc)<input maxLength={160} placeholder="Mặc định dùng câu hỏi đầu tiên" value={customTitle} disabled={busy} onChange={e => setCustomTitle(e.target.value)} /></label>}
      {welcome && <div className="ta-welcome">
        <h2>Bạn muốn <em>khám phá</em> điều gì?</h2>
        <div className="ta-cards">{suggestions.map(({ image, icon: Icon, label, title, question, days: count }) =>
          <button type="button" key={image} className="ta-card" title={question} aria-pressed={draft === question} onClick={() => {
            setDraft(question); setDays(count); setError(''); input.current?.focus()
          }}>
            <img src={'/images/di-san/' + image} alt="" />
            <span><Icon size={15} />{label}</span><strong>{title}</strong><ArrowUpRight size={18} />
          </button>)}
        </div>
      </div>}
      {!welcome && <div className="ta-thread" ref={thread} role="log" aria-live="polite" aria-label="Nội dung hội thoại" tabIndex={0}>
        {!busy && <LoadState {...log} retry={log.reload} />}
        {messages?.map(m => m.vai === 'ASSISTANT'
          ? <Reply message={m} key={m.tinNhanAiId} savedId={saved[m.tinNhanAiId]} title={log.data!.hoiThoai.tieuDe}
              onSaved={id => setSaved(current => ({ ...current, [m.tinNhanAiId]: id }))} />
          : <p key={m.tinNhanAiId} className="ta-user">{m.noiDung}</p>)}
        {pending && <div><p className="ta-user">{pending}</p><p className="ta-pending"><LoaderCircle className="spinner" size={17} /> Đang tìm gợi ý cho bạn…</p></div>}
      </div>}
      <LoadState {...status} retry={status.reload} />
      {status.data && !status.data.daCauHinh && <p className="ta-notice">Trợ lý chưa sẵn sàng. Bạn vẫn có thể xem hội thoại và lưu đề xuất cũ. <button type="button" onClick={status.reload}>Kiểm tra lại</button> hoặc <Link to="/hanh-trinh?moi=1">tự tạo lịch trình</Link>.</p>}
      {error && <div className="ta-error"><Feedback error={error} /><button type="button" disabled={!canSend} onClick={() => void send()}>Gửi lại</button></div>}
      {archived ? <p className="ta-notice">Hội thoại đã được lưu trữ. Chọn “Hội thoại mới” để đặt câu hỏi khác.</p> : <>
        <form className="ta-compose" onSubmit={e => { e.preventDefault(); void send() }}>
          <div className="ta-input"><Sparkles size={19} />
            <textarea ref={input} name="question" aria-label="Câu hỏi" placeholder={messages?.length ? 'Hỏi thêm hoặc yêu cầu chỉnh lịch trình…' : 'Ví dụ: Lên lịch trình đi Huế cho 2 người, ngân sách 3 triệu…'}
              value={busy ? '' : draft} rows={2} disabled={busy} required maxLength={2500}
              onChange={event => {
                const text = event.target.value
                setDraft(text); setError('')
                const match = text.match(duration)
                if (match) setDays(Math.min(14, Math.max(1, Number(match[1]))))
              }}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault(); event.currentTarget.form?.requestSubmit()
                }
              }} />
            {!busy && !!draft && <button type="button" aria-label="Xóa câu hỏi" onClick={() => { setDraft(''); setError(''); input.current?.focus() }}><X size={16} /></button>}
          </div>
          <div className="ta-options">
            <label><span><CalendarDays size={14} /> Khởi hành</span><input type="date" name="departure" value={departure} disabled={busy} onChange={e => setDeparture(e.target.value)} /></label>
            <label><span><CalendarRange size={14} /> Thời lượng</span><select name="days" value={days} disabled={busy} onChange={e => {
              setDays(Number(e.target.value)); setDraft(draft.replace(duration, e.target.value + ' ngày'))
            }}>{Array.from({length: 14}, (_, i) => <option key={i} value={i + 1}>{i + 1} ngày</option>)}</select></label>
            <button className="button primary" disabled={!canSend}>{busy ? 'Đang gửi…' : 'Gửi câu hỏi'} <Send size={16} /></button>
          </div>
        </form>
        <p className="ta-note">Khi có lịch trình phù hợp, chọn <strong>Lưu vào hành trình</strong> để chỉnh sửa và theo dõi chuyến đi.</p>
      </>}
    </section>
  </div>
}
