import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Ticket } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { api, ApiError } from '../../shared/api'
import { money } from '../../shared/format'
import { useAction } from '../../shared/hooks'
import type { Experience } from '../../shared/types'
import { Empty, Feedback, LoadState, Status } from '../../shared/ui'
import { useSession } from '../accounts/session'
import { bookable, dayOf, timeRange, vnDayLabel } from './bookingModel'
import type { BookingReceipt, PublicSlot } from './bookingModel'
import { useBookingClock } from './useBookingClock'

type Props = { experience: Experience; slots: PublicSlot[]; reload: () => void }

export function ExperienceBooking({ experience, slots, reload }: Props) {
  const { profile, loading } = useSession()
  const location = useLocation()
  const booking = useRef<HTMLElement>(null)
  useEffect(() => {
    if (location.hash !== '#lich-trai-nghiem') return
    booking.current?.focus({ preventScroll: true })
    booking.current?.scrollIntoView({ block: 'start' })
  }, [location.hash, experience.traiNghiemId])
  const wanted = Number(new URLSearchParams(location.search).get('lich'))
  const now = useBookingClock()
  const available = (s: PublicSlot) => bookable(s, now)
  const first = slots.find(s => s.lichTraiNghiemId === wanted && available(s)) ?? slots.find(available) ?? slots[0]
  const [day, setDay] = useState(first ? dayOf(first.batDauUtc) : '')
  const [slotId, setSlotId] = useState<number | undefined>(first?.lichTraiNghiemId)
  const [people, setPeople] = useState('1')
  const [note, setNote] = useState('')
  const [review, setReview] = useState(false)
  const [receipt, setReceipt] = useState<(BookingReceipt & { time: string }) | null>(null)
  const attempt = useRef<{ payload: string; id: string } | null>(null)
  const lock = useRef(false)
  const action = useAction()
  const days = [...new Set(slots.map(s => dayOf(s.batDauUtc)))]
  const activeDay = days.includes(day) ? day : first && dayOf(first.batDauUtc)
  const daySlots = slots.filter(s => dayOf(s.batDauUtc) === activeDay)
  const slot = daySlots.find(s => s.lichTraiNghiemId === slotId)
  const capacity = Math.min(500, slot?.soChoCon ?? 0)
  const count = Number(people)
  const valid = !!slot && available(slot) && Number.isInteger(count) && count >= 1 && count <= capacity
  const total = experience.giaMoiNguoi == null ? 'Liên hệ đối tác' : money(count * experience.giaMoiNguoi)

  async function send() {
    if (lock.current || !profile || !valid || !slot || !bookable(slot)) return
    lock.current = true
    try {
      await action.run(async () => {
        const input = { lichTraiNghiemId: slot.lichTraiNghiemId, soNguoi: count, ghiChu: note.trim() || null }
        const payload = JSON.stringify(input)
        if (attempt.current?.payload !== payload) attempt.current = { payload, id: crypto.randomUUID() }
        try {
          const result = await api<BookingReceipt>('/yeu-cau-tham-gia', 'POST', { ...input, maYeuCau: attempt.current.id })
          setReceipt({ ...result, time: `${vnDayLabel(dayOf(slot.batDauUtc))} · ${timeRange(slot)}` })
        } catch (err) {
          // A lost response may already have created a booking. Keep its retry key and draft.
          if (err instanceof ApiError && [400, 404, 409, 422].includes(err.status)) reload()
          throw err
        }
      }, '')
    } finally { lock.current = false }
  }

  return <aside className="surface exp-booking" id="lich-trai-nghiem" ref={booking} tabIndex={-1} aria-label="Đặt chỗ trải nghiệm">
    <header className="exp-booking-header">
      <div><p className="eyebrow">ĐẶT LỊCH TRẢI NGHIỆM</p>
        <h2>{receipt ? 'Yêu cầu của bạn' : review ? 'Kiểm tra yêu cầu' : 'Chọn ngày và suất'}</h2>
      </div>
      <span className="exp-booking-icon"><Ticket size={23} aria-hidden="true" /></span>
    </header>
    {receipt ? <div role="status" className="form-stack">
      <Status value={receipt.trangThai} /><strong>Yêu cầu #{receipt.yeuCauId} · {experience.ten}</strong>
      <p>{receipt.time} (giờ Việt Nam)<br />{receipt.soNguoi} khách · Tạm tính: {receipt.donGiaDuKien == null ? 'Liên hệ đối tác' : money(receipt.donGiaDuKien * receipt.soNguoi)}</p>
      <p>Theo dõi phản hồi của đối tác hoặc hủy trước giờ bắt đầu trong mục Vé trải nghiệm.</p>
      <Link className="button primary" to="/yeu-cau-tham-gia">Xem vé trải nghiệm của tôi</Link>
      <small>Đặt chỗ chưa cộng điểm. Sau khi đối tác xác nhận bạn đã tham gia, hãy xem <Link className="text-link" to="/ho-chieu">hộ chiếu di sản</Link>.</small>
    </div> : <>
      <p className="exp-hint exp-booking-hint"><CalendarDays size={17} aria-hidden="true" /><span>Giờ Việt Nam (UTC+7). Chỗ chỉ được giữ khi đối tác xác nhận.</span></p>
      {!slots.length ? <Empty title="Chưa có lịch mở sắp tới." /> : !review ? <form className="form-stack" onSubmit={e => { e.preventDefault(); if (profile && valid) setReview(true) }}>
        <label>Ngày tham gia<select value={activeDay ?? ''} onChange={e => {
          const next = slots.find(s => dayOf(s.batDauUtc) === e.target.value && available(s))
          setDay(e.target.value); setSlotId(next?.lichTraiNghiemId); setPeople('1')
        }}>{days.map(d => <option key={d} value={d}>{vnDayLabel(d)}{slots.some(s => dayOf(s.batDauUtc) === d && available(s)) ? '' : ' · Không còn suất'}</option>)}</select></label>
        <fieldset className="exp-slots"><legend>Suất trong ngày</legend>{daySlots.map(s => <label className="exp-slot-option" key={s.lichTraiNghiemId}>
          <input type="radio" name="exp-slot" checked={slotId === s.lichTraiNghiemId && available(s)} disabled={!available(s)} onChange={() => { setSlotId(s.lichTraiNghiemId); setPeople('1') }} />
          <span><strong>{timeRange(s)}</strong><small>{available(s) ? `Còn ${s.soChoCon} chỗ` : 'Không còn nhận khách'}</small></span>
        </label>)}</fieldset>
        {loading ? <LoadState loading /> : profile ? <>
          <label>Số người<input type="number" min={1} max={capacity || 1} step="1" value={people} disabled={!slot || !bookable(slot)} onChange={e => setPeople(e.target.value)} required /></label>
          <label>Ghi chú cho đối tác (không bắt buộc)<textarea rows={2} maxLength={500} placeholder="Ví dụ: Nhóm có trẻ nhỏ đi cùng" value={note} onChange={e => setNote(e.target.value)} /></label>
          <div className="exp-total"><span>Tạm tính</span><strong>{valid ? total : '—'}</strong></div>
          <button className="button primary" disabled={!valid}>Kiểm tra yêu cầu</button>
        </> : <Link to="/dang-nhap" state={{ from: location.pathname + (slot && bookable(slot) ? `?lich=${slot.lichTraiNghiemId}` : '') }} className="button primary">Đăng nhập để đặt chỗ</Link>}
      </form> : <div className="form-stack">
        <strong>{experience.ten}</strong>
        {slot && <p><CalendarDays size={16} /> {vnDayLabel(dayOf(slot.batDauUtc))}<br />{timeRange(slot)} · {count} khách</p>}
        {note.trim() && <p className="exp-note"><strong>Ghi chú:</strong> {note.trim()}</p>}
        <div className="exp-total"><span>Tạm tính</span><strong>{total}</strong></div>
        {!valid && <Feedback error="Suất này không còn đủ chỗ. Hãy chọn lại ngày, giờ hoặc số khách." />}
        <button type="button" className="button primary" disabled={!valid || !profile || action.busy} onClick={() => void send()}>{action.busy ? 'Đang gửi…' : 'Gửi yêu cầu đặt chỗ'}</button>
        <button type="button" className="button outline" disabled={action.busy} onClick={() => setReview(false)}>Chỉnh sửa lựa chọn</button>
      </div>}
      <Feedback error={action.error} />
      {profile && <Link className="text-link exp-ticket-link" to="/yeu-cau-tham-gia">Vé trải nghiệm của tôi →</Link>}
    </>}
  </aside>
}
