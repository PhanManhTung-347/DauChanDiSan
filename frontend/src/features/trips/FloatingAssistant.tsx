import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { Compass, MessageCircle, Plus, Send, X } from 'lucide-react'
import { Link, useMatch } from 'react-router-dom'
import { useSession } from '../accounts/session'
import { LoadState } from '../../shared/ui'
import './chat-trip.css'

const AssistantChat = lazy(() => import('./AssistantChat'))
type Topic = { title: string; pattern: RegExp; answer: string; to: string; label: string }
const topics: Topic[] = [
  { title: 'Check-in ở đâu?', pattern: /\b(check in|ghi dau)\b/,
    answer: 'Mở trang Check-in, chọn di sản và cho trình duyệt quyền lấy vị trí. Khi GPS đã sẵn sàng, bấm Check-in. Bạn có thể thêm ảnh và ghi chú.',
    to: '/check-in', label: 'Mở Check-in' },
  { title: 'Cách lưu hành trình?', pattern: /\b(luu hanh trinh|luu de xuat|tao hanh trinh thu cong)\b/,
    answer: 'Mở Hành trình của tôi, chọn Tạo mới rồi thêm các điểm theo ngày. Nếu trợ lý đã lập lịch, bạn cũng có thể bấm Lưu vào hành trình ngay trong ô chat.',
    to: '/hanh-trinh', label: 'Mở Hành trình của tôi' },
  { title: 'Gửi đóng góp thế nào?', pattern: /\b(dong gop|gui tu lieu)\b/,
    answer: 'Mở trang Đóng góp, chọn di sản, điền thông tin và gửi để chờ duyệt. Bạn có thể xem trạng thái ngay trên trang đó.',
    to: '/dong-gop', label: 'Mở Đóng góp' },
  { title: 'Sổ tay ở đâu?', pattern: /\b(so tay|nhat ky)\b/,
    answer: 'Mở Sổ tay, chọn hành trình rồi thêm ghi chú hoặc ảnh. Bạn có thể gắn ghi chép vào một lần check-in của chuyến đi.',
    to: '/so-tay', label: 'Mở Sổ tay' },
]
const signIn = { answer: 'Đăng nhập để hỏi về di sản, lập lịch và lưu hành trình. Bạn vẫn có thể hỏi cách sử dụng trang web tại đây.',
  to: '/dang-nhap', label: 'Đăng nhập' }

function GuestHelp({ open, close }: { open: boolean; close: () => void }) {
  const [turns, setTurns] = useState<{ question: string; topic: typeof signIn }[]>([])
  const [draft, setDraft] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open) input.current?.focus() }, [open])
  useEffect(() => {
    if (open && thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [open, turns])

  function send(question: string) {
    if (!question.trim()) return
    const words = question.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ')
    const topic = topics.find(item => item.pattern.test(words)) ?? signIn
    setTurns(current => [...current, { question, topic }]); setDraft('')
  }
  return <div className="dcds-chat-guest">
    <header className="dcds-chat-header">
      <span className="dcds-chat-avatar"><Compass size={24} /></span>
      <div><strong>Trợ lý Dấu Chân Di Sản</strong><small>Hướng dẫn sử dụng</small></div>
      <button type="button" title="Hội thoại mới" aria-label="Hội thoại mới"
        onClick={() => { setTurns([]); setDraft(''); input.current?.focus() }}><Plus size={19} /></button>
      <button type="button" aria-label="Đóng chat" onClick={close}><X size={20} /></button>
    </header>
    <div ref={thread} className="dcds-chat-thread" role="log" aria-live="polite" aria-label="Tin nhắn">
      <p className="dcds-chat-bubble">Chào bạn! Mình có thể hướng dẫn check-in, ghi sổ tay hoặc lưu hành trình. <Link to="/dang-nhap" onClick={close}>Đăng nhập</Link> để lên lịch cho chuyến đi.</p>
      <div className="dcds-chat-chips">{topics.map(({ title }) =>
        <button type="button" key={title} onClick={() => send(title)}>{title}</button>)}</div>
      {turns.map(({ question, topic }, i) => <div key={i} className="dcds-chat-turn">
        <p className="dcds-chat-bubble dcds-chat-user">{question}</p>
        <p className="dcds-chat-bubble">{topic.answer} <Link to={topic.to} onClick={close}>{topic.label}</Link></p>
      </div>)}
    </div>
    <form className="dcds-chat-compose" onSubmit={e => { e.preventDefault(); send(draft) }}>
      <div>
        <textarea ref={input} rows={2} aria-label="Câu hỏi của bạn" placeholder="Nhập câu hỏi của bạn…"
          value={draft} maxLength={2500} onChange={e => setDraft(e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault(); e.currentTarget.form?.requestSubmit()
            }
          }} />
        <button type="submit" aria-label="Gửi câu hỏi" disabled={!draft.trim()}><Send size={18} /></button>
      </div>
    </form>
  </div>
}

function Launcher({ authenticated }: { authenticated: boolean }) {
  const { profile } = useSession()
  const [visible, setVisible] = useState<boolean>()
  const launcher = useRef<HTMLButtonElement>(null)
  const dialogId = useId()
  function close() {
    setVisible(false)
    launcher.current?.focus()
  }
  // Keep the draft and pending request alive when minimized, but load nothing until first opened.
  return <aside className="dcds-chat" aria-label="Hỗ trợ người dùng" onKeyDown={e => {
    if (e.key === 'Escape' && visible) close()
  }}>
    {visible !== undefined && <section hidden={!visible} id={dialogId} className="dcds-chat-window" role="dialog" aria-label="Trợ lý di sản">
      {authenticated && profile ? <Suspense fallback={<LoadState loading />}>
        <AssistantChat profile={profile} onClose={close} open={visible} />
      </Suspense> : <GuestHelp open={visible} close={close} />}
    </section>}
    <button className="dcds-chat-launcher" type="button" ref={launcher} aria-expanded={!!visible}
      aria-controls={visible ? dialogId : undefined} onClick={() => visible ? close() : setVisible(true)}>
      <MessageCircle size={22} /><span>{visible ? 'Ẩn trợ lý' : 'Trợ lý di sản'}</span>
    </button>
  </aside>
}

export function FloatingAssistant({ authenticated }: { authenticated: boolean }) {
  const fullPage = useMatch('/tro-ly')
  return fullPage ? null : <Launcher authenticated={authenticated} />
}
