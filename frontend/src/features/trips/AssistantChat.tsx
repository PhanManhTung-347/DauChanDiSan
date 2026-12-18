import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, ChevronDown, Compass, History, Landmark, LoaderCircle, LocateFixed, Map, Maximize2, MessageCircle, PenLine, Plus, Route, Send, SlidersHorizontal, Sparkles, Utensils, X } from 'lucide-react'
import type { Profile } from '../../shared/types'
import { Feedback, LoadState } from '../../shared/ui'
import { vnDate } from '../../shared/format'
import { AssistantReply } from './AssistantReply'
import { useAssistant } from './useAssistant'
import './assistant.css'

const starters = [
  { image: 'ngo-mon.webp', icon: Route, label: 'Lập lịch trình', title: 'Huế trong 2 ngày',
    question: 'Lên lịch trình khám phá Huế trong 2 ngày cho 2 người, tổng ngân sách 3 triệu đồng.' },
  { image: 'cau-chua.webp', icon: Utensils, label: 'Ăn uống & lưu trú', title: 'Ăn ở đâu tại Hội An?',
    question: 'Gợi ý quán ăn và chỗ ở tại Hội An kèm giá tham khảo.' },
  { image: 'thang-long.webp', icon: Landmark, label: 'Khám phá di sản', title: 'Di sản Hà Nội',
    question: 'Hà Nội có những di sản nào? Giới thiệu ngắn gọn từng địa điểm.' },
]

type ChatState = ReturnType<typeof useAssistant>
function Recent({ state, onSelect, onClose }: {
  state: ChatState; onSelect: (id?: number) => void; onClose?: () => void
}) {
  const [filter, setFilter] = useState('')
  const { history, busy, chat } = state
  const matching = history.data?.filter(c => c.tieuDe.toLocaleLowerCase('vi').includes(filter.trim().toLocaleLowerCase('vi')))
  return <>
    <h2><History size={16} /> Hội thoại gần đây</h2>
    <LoadState {...history} retry={history.reload} />
    {(filter || (history.data?.length ?? 0) > 5) && <input type="search" aria-label="Tìm hội thoại" placeholder="Tìm hội thoại…" value={filter} onChange={e => setFilter(e.target.value)} />}
    {matching && !matching.length && <p>{filter ? 'Không tìm thấy hội thoại.' : 'Hội thoại sẽ xuất hiện ở đây sau khi bạn gửi câu hỏi đầu tiên.'}</p>}
    <div className="ta-list">{matching?.map(c => <button type="button" key={c.hoiThoaiId} disabled={busy} title={c.tieuDe}
      aria-current={chat === c.hoiThoaiId} onClick={() => onSelect(c.hoiThoaiId)}>
      <MessageCircle size={16} /><span>{c.tieuDe}<small>{vnDate(c.taoLucUtc?.slice(0, 10))}{c.daLuuTru && ' · Đã lưu trữ'}</small></span>
    </button>)}</div>
    <Link className="ta-trips" to="/hanh-trinh" onClick={onClose}><Map size={17} /> Hành trình của tôi <ArrowUpRight size={16} /></Link>
  </>
}

function Options({ state: s, consent, onClose }: { state: ChatState; consent: boolean; onClose?: () => void }) {
  return <div className="ta-options">
    <div className="ta-dates">
      <label>Khởi hành<input type="date" name="departure" value={s.departure} disabled={s.busy} onChange={e => s.setDeparture(e.target.value)} /></label>
      <label>Số ngày<select name="days" value={s.days} disabled={s.busy} onChange={e => s.setDays(e.target.value)}>
        <option value="">Để trống</option>
        {Array.from({ length: 14 }, (_, i) => <option key={i} value={i + 1}>{i + 1} ngày</option>)}
      </select></label>
    </div>
    <div className="ta-privacy">
      <label><input type="checkbox" checked={consent && s.personalize} disabled={!consent || s.busy}
        onChange={e => s.setPersonalize(e.target.checked)} /> Cá nhân hóa hội thoại</label>
      {consent ? <small>Dựa trên sở thích, điểm đã ghé, chuyến đi và thử thách của bạn.</small>
        : <small>Bật “Cá nhân hóa gợi ý” trong <Link to="/tai-khoan" onClick={onClose}>Hồ sơ</Link> để sử dụng.</small>}
      <label><input type="checkbox" checked={s.shareLocation} disabled={s.busy} onChange={e => s.setShareLocation(e.target.checked)} />
        Gửi vị trí GPS chỉ cho câu này</label>
      <small>Chỉ lấy vị trí khi bạn nhấn gửi. Bạn cũng có thể nhập địa danh.</small>
    </div>
  </div>
}

export default function AssistantChat({ profile, onClose, open = true }: {
  profile: Profile; onClose?: () => void; open?: boolean
}) {
  const compact = !!onClose
  const s = useAssistant(profile)
  const [saved, setSaved] = useState<Record<number, number>>({})
  const [historyOpen, setHistoryOpen] = useState(false)
  const [naming, setNaming] = useState(false)
  const [options, setOptions] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const id = useId()
  const { messages, pending, chat, busy, archived, status, log } = s
  const latestId = messages.at(-1)?.tinNhanAiId
  const welcome = !busy && !messages.length && !s.loading && !s.loadError && !archived
  const subtitle = log?.hoiThoai.tieuDe || 'Khám phá di sản, lên lịch chuyến đi'
  const consent = !!profile.choPhepCaNhanHoa

  useEffect(() => {
    if (!open || !compact) return
    input.current?.focus({ preventScroll: true })
  }, [open, compact])
  useEffect(() => {
    const box = thread.current
    if (!open || !box) return
    const last = box.lastElementChild
    if (last instanceof HTMLElement) box.scrollTop = last.offsetTop - 12
    else box.scrollTop = 0
  }, [latestId, pending, open, chat])

  function select(row?: number) {
    if (!s.switchChat(row)) return
    setHistoryOpen(false); setNaming(false); setOptions(false)
    if (!row) input.current?.focus()
  }
  function fill(text: string) {
    if (busy || (s.draft.trim() && text !== s.draft && !confirm('Thay câu hỏi chưa gửi bằng gợi ý này?'))) return
    s.setDraft(text); s.setError(''); input.current?.focus()
  }
  function toggleHistory() {
    if (!historyOpen) s.history.reload()
    setHistoryOpen(!historyOpen)
  }
  function send() {
    if (!s.canSend) return
    setOptions(false); setHistoryOpen(false)
    void s.send()
  }
  const recent = <Recent state={s} onSelect={select} onClose={onClose} />
  const toggle = <button className="ta-toggle" type="button" aria-label="Lịch sử" title="Lịch sử" aria-expanded={historyOpen}
    aria-controls={id} onClick={toggleHistory}><History size={18} />{!compact && <> Lịch sử <ChevronDown size={15} /></>}</button>
  return <div className={compact ? 'ta-chat ta-compact' : 'ta-chat ta-page'}>
    {!compact && <aside className={'ta-history' + (historyOpen ? ' is-open' : '')} aria-label="Lịch sử hội thoại">
      <button className="button primary ta-new" type="button" disabled={busy} onClick={() => select()}><Plus size={18} /> Hội thoại mới</button>
      {toggle}
      <div className="ta-recent" id={id}>{recent}</div>
    </aside>}
    <section className="ta-main">
      <header className="ta-top">
        <div className="ta-emblem"><Compass size={28} strokeWidth={1.5} /></div>
        <div className="ta-heading">{compact ? <h2>Trợ lý hành trình</h2> : <h1>Trợ lý hành trình</h1>}
          <p title={subtitle}>{subtitle}</p>
        </div>
        {compact ? <div className="ta-controls">
          {toggle}
          <button type="button" aria-label="Hội thoại mới" title="Hội thoại mới" disabled={busy} onClick={() => select()}><Plus size={19} /></button>
          {busy ? <button type="button" aria-label="Mở trang trợ lý" disabled><Maximize2 size={17} /></button>
            : <Link to="/tro-ly" aria-label="Mở trang trợ lý" title="Mở trang trợ lý" onClick={e => {
              if (s.draft.trim() && !confirm('Mở trang trợ lý và bỏ câu hỏi chưa gửi?')) e.preventDefault()
            }}><Maximize2 size={17} /></Link>}
          <button type="button" aria-label="Đóng chat" onClick={onClose}><X size={20} /></button>
        </div> : !chat && <button className="ta-name" type="button" title="Đặt tên hội thoại" aria-label="Đặt tên hội thoại" aria-expanded={naming} onClick={() => setNaming(!naming)} disabled={busy}><PenLine size={16} /><span>Đặt tên</span></button>}
      </header>
      {compact && <aside className="ta-history" id={id} hidden={!historyOpen} aria-label="Lịch sử hội thoại">{recent}</aside>}
      {!chat && naming && <label className="ta-naming">Tên hội thoại (không bắt buộc)<input maxLength={160} placeholder="Mặc định dùng câu hỏi đầu tiên" value={s.title} disabled={busy} onChange={e => s.setTitle(e.target.value)} /></label>}
      <div className="ta-thread" ref={thread} role="log" aria-live="polite" aria-label="Nội dung hội thoại" tabIndex={0}>
        {welcome && <section className="ta-welcome">
          <h2>Bạn muốn <em>khám phá</em> điều gì?</h2>
          <div className="ta-cards">{starters.map(({ image, icon: Icon, label, title, question }) =>
            <button type="button" key={image} className="ta-card" title={question} aria-pressed={s.draft === question} onClick={() => fill(question)}>
              <img src={'/images/di-san/' + image} alt="" />
              <span><Icon size={15} />{label}</span><strong>{title}</strong><ArrowUpRight size={18} />
            </button>)}
          </div>
          <div className="ta-chips">{['Cách check-in?', 'Có gì gần tôi?', 'Thử thách di sản'].map(text =>
            <button type="button" key={text} onClick={() => fill(text)}>{text}</button>)}</div>
        </section>}
        <LoadState loading={s.loading} error={s.loadError} retry={s.reload} />
        {messages.map((m, i) => m.vai === 'ASSISTANT'
          ? <AssistantReply key={m.tinNhanAiId} message={m} savedId={saved[m.tinNhanAiId]} title={subtitle}
              question={messages[i - 1]?.vai === 'USER' ? messages[i - 1].noiDung : undefined}
              latest={i === messages.length - 1} editable={!busy && !archived} onDraft={fill} onOpen={onClose}
              onSaved={tripId => setSaved(current => ({ ...current, [m.tinNhanAiId]: tripId }))} />
          : <p key={m.tinNhanAiId} className="ta-user">{m.noiDung}</p>)}
        {pending && <div><p className="ta-user">{pending}</p><p className="ta-pending"><LoaderCircle className="spinner" size={17} /> {s.locating ? 'Đang lấy vị trí…' : 'Đang tìm gợi ý cho bạn…'}</p></div>}
      </div>
      <div className="ta-footer">
        <LoadState {...status} retry={status.reload} />
        {status.data && !status.data.daCauHinh && <p className="ta-notice">Trợ lý chưa sẵn sàng. Bạn vẫn có thể xem hội thoại và lưu đề xuất cũ. <button type="button" onClick={status.reload}>Kiểm tra lại</button> hoặc <Link to="/hanh-trinh?moi=1" onClick={onClose}>tự tạo lịch trình</Link>.</p>}
        {s.error && <div className="ta-error"><Feedback error={s.error} /><button type="button" disabled={!s.canSend} onClick={send}>Gửi lại</button></div>}
        {archived ? <p className="ta-notice">Hội thoại đã được lưu trữ. Chọn “Hội thoại mới” để đặt câu hỏi khác.</p> :
          <form className="ta-compose" onSubmit={e => { e.preventDefault(); send() }}>
            {options && <Options state={s} consent={consent} onClose={onClose} />}
            <div className="ta-input"><Sparkles size={18} />
              <textarea ref={input} name="question" aria-label="Câu hỏi" placeholder={messages.length ? 'Hỏi thêm hoặc yêu cầu chỉnh lịch trình…' : 'Nhập câu hỏi hoặc mô tả chuyến đi…'}
                value={busy ? '' : s.draft} rows={2} disabled={busy} required maxLength={2500}
                onChange={e => { s.setDraft(e.target.value); s.setError('') }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault(); e.currentTarget.form?.requestSubmit()
                  }
                }} />
              {!busy && !!s.draft && <button type="button" aria-label="Xóa câu hỏi" onClick={() => { s.setDraft(''); s.setError(''); input.current?.focus() }}><X size={16} /></button>}
            </div>
            <div className="ta-submit">
              <button className="ta-settings" type="button" aria-expanded={options} disabled={busy} onClick={() => setOptions(!options)}>
                <SlidersHorizontal size={16} /> <span>{compact ? 'Tùy chọn' : 'Ngày đi & tùy chọn'}</span><ChevronDown size={14} />
              </button>
              {!busy && <div className="ta-flags">
                {s.departure && <span><CalendarDays size={14} /> {vnDate(s.departure)}</span>}
                {s.days && <span>{s.days} ngày</span>}
                {consent && s.personalize && <span>Cá nhân hóa</span>}
                {s.shareLocation && <span><LocateFixed size={14} /> GPS</span>}
              </div>}
              <button className="button primary" type="submit" disabled={!s.canSend} aria-label="Gửi câu hỏi">{!compact && <span>{busy ? 'Đang gửi…' : 'Gửi câu hỏi'}</span>}<Send size={17} /></button>
            </div>
          </form>}
      </div>
    </section>
  </div>
}
