import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import { today, vnDate } from '../../shared/format'
import { useAction } from '../../shared/hooks'
import { Feedback } from '../../shared/ui'
import { addDays, proposalDates } from './proposal'
import type { Proposal } from './proposal'

export function ProposalSave({ plan, messageId, title, savedId, onSaved, onOpen }: {
  plan: Proposal; messageId: number; title: string; savedId?: number; onSaved: (id: number) => void; onOpen?: () => void
}) {
  const defaults = proposalDates(plan, today())
  const [start, setStart] = useState(defaults.start)
  const [days, setDays] = useState(defaults.days)
  const end = addDays(start, days - 1)
  const action = useAction()
  if (savedId) return <Link to={'/hanh-trinh?hanhTrinhId=' + savedId} onClick={onOpen}>Mở hành trình vừa lưu</Link>
  return <form className="form-stack dcds-chat-save" onSubmit={event => {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('title') ?? '').trim()
    void action.run(async () => {
      if (!name || !end || days < defaults.lastStop) throw new Error('Kiểm tra tên, ngày khởi hành và thời lượng của lịch.')
      const row = await api<{ hanhTrinhId: number }>('/hanh-trinh', 'POST', {
        tinNhanAiId: messageId, tieuDe: name, ngayBatDau: start, ngayKetThuc: end,
      })
      onSaved(row.hanhTrinhId)
    })
  }}>
    <label>Tên hành trình<input name="title" defaultValue={title} maxLength={160} required /></label>
    <label>Ngày khởi hành<input type="date" value={start} onChange={e => setStart(e.target.value)} required /></label>
    <label>Số ngày<input type="number" min={defaults.lastStop} max={90} value={days || ''} onChange={e => setDays(Number(e.target.value))} required /></label>
    <small>Kết thúc: {vnDate(end)}. Có điểm đến đến ngày {defaults.lastStop}.</small>
    {plan.ngayKhoiHanh && start !== plan.ngayKhoiHanh && <small>Đổi ngày lưu không kiểm tra lại giờ mở cửa. Hãy lập lịch mới nếu cần tính lại.</small>}
    <Feedback error={action.error} />
    <button className="button outline" disabled={action.busy}>{action.busy ? 'Đang lưu…' : 'Lưu vào hành trình'}</button>
    <small>Để chỉnh lịch gần nhất, hãy gửi yêu cầu trong hội thoại, ví dụ “bỏ bữa trưa ngày 1”.</small>
  </form>
}
