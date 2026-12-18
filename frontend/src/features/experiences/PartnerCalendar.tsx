import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { api } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Feedback, LoadState } from '../../shared/ui'
import { dayOf, instant, slotStates, timeRange, vnDayLabel, vnInput } from './bookingModel'
import type { PartnerSlot, SlotState } from './bookingModel'
import { useBookingClock } from './useBookingClock'

const moveMonth = (month: string, by: number) => {
  const first = new Date(month + '-01T00:00:00Z')
  first.setUTCMonth(first.getUTCMonth() + by)
  return first.toISOString().slice(0, 7)
}

type CalendarProps = { path: string; duration: number; canEdit: boolean; initialDay?: string }
export function PartnerCalendar({ path, duration, canEdit, initialDay }: CalendarProps) {
  const today = dayOf(new Date(useBookingClock()).toISOString())
  const [day, setDay] = useState(initialDay ?? today)
  const [edit, setEdit] = useState<PartnerSlot | 'new' | null>(null)
  const [saved, setSaved] = useState('')
  const month = day.slice(0, 7)
  const slots = useResource<PartnerSlot[]>(`${path}?thang=${month}-01`)
  const first = new Date(month + '-01T00:00:00Z')
  const offset = (first.getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const byDay = new Map<string, PartnerSlot[]>()
  for (const s of slots.data ?? []) {
    const key = dayOf(s.batDauUtc)
    const group = byDay.get(key)
    if (group) group.push(s)
    else byDay.set(key, [s])
  }
  const daySlots = byDay.get(day) ?? []
  function choose(value: string) {
    if (Number(value.slice(0, 4)) < 1900 || Number(value.slice(0, 4)) > 9998) return
    setDay(value); setEdit(null); setSaved('')
  }
  return <div className="exp-calendar">
    <div className="exp-month-nav"><button type="button" className="button outline" aria-label="Tháng trước" onClick={() => choose(moveMonth(month, -1) + '-01')}><ChevronLeft size={16} /></button>
      <label>Tháng hiển thị<input type="month" value={month} onChange={e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) choose(e.target.value + '-01') }} /></label>
      <button type="button" className="button outline" aria-label="Tháng sau" onClick={() => choose(moveMonth(month, 1) + '-01')}><ChevronRight size={16} /></button>
      <button type="button" className="button quiet" onClick={() => choose(today)}>Hôm nay</button>
    </div>
    <LoadState {...slots} retry={slots.reload} />
    {slots.data && <><div className="exp-month-grid" role="group" aria-label={`Lịch tháng ${month}`}>
      {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(d => <span key={d} aria-hidden="true">{d}</span>)}
      {Array.from({ length: offset }, (_, i) => <span key={'empty' + i} />)}
      {Array.from({ length: count }, (_, i) => {
        const date = month + '-' + String(i + 1).padStart(2, '0')
        const n = byDay.get(date)?.length ?? 0
        return <button type="button" key={date} aria-pressed={day === date} aria-current={date === today ? 'date' : undefined}
          aria-label={`${vnDayLabel(date)}, ${n} suất`} onClick={() => choose(date)}>
          <strong>{i + 1}</strong>{n > 0 && <small>{n} suất</small>}</button>
      })}
    </div>
    <div className="exp-day-heading"><div><small className="eyebrow">LỊCH TRONG NGÀY</small><h3>{vnDayLabel(day)}</h3></div>
      {canEdit && <button className="button outline" onClick={() => { setEdit('new'); setSaved('') }}><Plus size={16} /> Thêm suất</button>}</div>
    {daySlots.length === 0 && <p>Chưa có suất vào ngày này.</p>}
    {daySlots.map(s => <div className="exp-slot-row" key={s.lichTraiNghiemId}><div><strong>{timeRange(s)}</strong>
      <small>Suất #{s.lichTraiNghiemId} · Đã giữ {s.soDaGiu}/{s.sucChua} chỗ · {slotStates[s.trangThai]}</small></div>
      {canEdit && <button className="button quiet" onClick={() => { setEdit(s); setSaved('') }}>Sửa suất</button>}</div>)}
    </>}
    {canEdit && edit && <SlotEditor key={`${day}:${edit === 'new' ? 'new' : edit.lichTraiNghiemId}`} slot={edit === 'new' ? undefined : edit}
      path={path} day={day} duration={duration} dismiss={() => setEdit(null)} saved={(date, id) => {
        setDay(date); setEdit(null); setSaved(`Đã lưu suất #${id}.`); slots.reload()
      }} />}
    <Feedback message={saved} />
  </div>
}

function SlotEditor({ slot, day, path, duration, dismiss, saved }: {
  slot?: PartnerSlot; day: string; path: string; duration: number; dismiss: () => void; saved: (day: string, id: number) => void
}) {
  const initialStart = slot ? vnInput(slot.batDauUtc) : `${day}T09:00`
  const initialEnd = slot ? vnInput(slot.ketThucUtc) : vnInput(new Date(new Date(initialStart + '+07:00').getTime() + duration * 60000).toISOString())
  const action = useAction()
  return <form className="form-stack exp-slot-editor" onSubmit={e => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const start = String(f.get('start') ?? initialStart), end = String(f.get('end') ?? initialEnd), state = String(f.get('state')) as SlotState
    void action.run(async () => {
      // Keep sub-minute precision of stored times on capacity/status-only edits.
      const batDauUtc = slot && start === initialStart ? instant(slot.batDauUtc).toISOString() : new Date(start + '+07:00').toISOString()
      const ketThucUtc = slot && end === initialEnd ? instant(slot.ketThucUtc).toISOString() : new Date(end + '+07:00').toISOString()
      if (ketThucUtc <= batDauUtc) throw new Error('Giờ kết thúc phải sau giờ bắt đầu.')
      if (state === 'MO' && (!slot || start !== initialStart || slot.trangThai !== 'MO') && Date.parse(batDauUtc) <= Date.now()) throw new Error('Chọn giờ bắt đầu trong tương lai để mở suất.')
      const result = await api<{ lichTraiNghiemId: number }>(path + (slot ? '/' + slot.lichTraiNghiemId : ''), slot ? 'PUT' : 'POST', {
        batDauUtc, ketThucUtc, sucChua: Number(f.get('capacity')), trangThai: state,
      })
      saved(start.slice(0, 10), result.lichTraiNghiemId)
    }, '')
  }}>
    <h3>{slot ? `Sửa suất #${slot.lichTraiNghiemId}` : 'Thêm suất mới'}</h3>
    <div className="form-grid"><label>Bắt đầu (giờ Việt Nam)<input name="start" type="datetime-local" defaultValue={initialStart} readOnly={!!slot && (slot.coYeuCauDangMo || slot.soDaGiu > 0)} required /></label>
      <label>Kết thúc (giờ Việt Nam)<input name="end" type="datetime-local" defaultValue={initialEnd} readOnly={!!slot && (slot.coYeuCauDangMo || slot.soDaGiu > 0)} required /></label></div>
    <div className="form-grid"><label>Sức chứa (khách)<input name="capacity" type="number" min={Math.max(1, slot?.soDaGiu ?? 0)} max={500} defaultValue={slot?.sucChua ?? 10} required /></label>
      <label>Trạng thái<select name="state" defaultValue={slot?.trangThai ?? 'MO'}>{Object.entries(slotStates).map(([k, v]) => <option key={k} value={k} disabled={k === 'HUY' && !!slot?.coYeuCauDangMo}>{v}</option>)}</select></label></div>
    {slot?.coYeuCauDangMo ? <small>Suất còn yêu cầu chờ hoặc vé đã xác nhận. Bạn có thể đóng để dừng nhận khách, nhưng chưa thể đổi giờ hay hủy.</small>
      : !!slot?.soDaGiu && <small>Suất đã có khách tham gia nên không thể đổi giờ.</small>}
    <Feedback error={action.error} /><div className="inline"><button className="button primary" disabled={action.busy}>{action.busy ? 'Đang lưu…' : 'Lưu suất'}</button>
      <button className="button outline" type="button" onClick={dismiss} disabled={action.busy}>Bỏ qua</button></div>
  </form>
}
