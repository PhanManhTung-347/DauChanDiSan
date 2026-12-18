import { useState } from 'react'
import { CalendarDays, Ticket, UsersRound } from 'lucide-react'
import { api } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Pager } from '../../shared/Pager'
import type { Experience, Page } from '../../shared/types'
import { Empty, Feedback, LoadState, PageTitle, Status } from '../../shared/ui'
import { PartnerExperienceEditor } from './PartnerExperienceEditor'
import { PartnerCalendar } from './PartnerCalendar'
import { dayOf, instant, slotStates, timeRange, vnDateTime } from './bookingModel'
import type { PartnerBooking } from './bookingModel'
import { useBookingClock } from './useBookingClock'
import './experiences.css'

type Partner = { doiTacId: number; ten: string; coTheSua: boolean }
type Panel = 'calendar' | 'requests' | 'content'
const panels: [Panel, string][] = [['calendar', 'Lịch và suất'], ['requests', 'Yêu cầu của khách'], ['content', 'Nội dung trải nghiệm']]

export function PartnerPage() {
  const partners = useResource<Partner[]>('/doi-tac/toi')
  const [selected, setSelected] = useState<number>()
  const partner = partners.data?.find(p => p.doiTacId === selected) ?? partners.data?.[0]
  const id = partner?.doiTacId
  return <><PageTitle eyebrow="KHÔNG GIAN ĐỐI TÁC" title="Lịch và khách tham gia" text="Quản lý suất trải nghiệm, xem ghi chú của khách và xử lý yêu cầu đặt chỗ." />
    <LoadState {...partners} retry={partners.reload} />
    {partners.data?.length === 0 && <Empty title="Tài khoản chưa được gắn vào đối tác." />}
    {!!partners.data?.length && <div className="surface"><label>Đơn vị đối tác<select value={id} onChange={e => setSelected(Number(e.target.value))}>
      {partners.data.map(p => <option value={p.doiTacId} key={p.doiTacId}>{p.ten}</option>)}</select></label></div>}
    {partner && <PartnerDesk key={partner.doiTacId} id={partner.doiTacId} canEdit={partner.coTheSua} />}
  </>
}

function PartnerDesk({ id, canEdit }: { id: number; canEdit: boolean }) {
  const [panel, setPanel] = useState<Panel>('calendar')
  const [selected, setSelected] = useState<number>()
  const [targetDay, setTargetDay] = useState<string>()
  const experiences = useResource<Experience[]>(`/doi-tac/${id}/trai-nghiem`)
  const experience = experiences.data?.find(x => x.traiNghiemId === selected) ?? experiences.data?.[0]
  const path = experience ? `/doi-tac/${id}/trai-nghiem/${experience.traiNghiemId}/lich` : null
  return <>{!canEdit && <p className="exp-hint">Bạn có thể xem lịch và xử lý yêu cầu của khách. Chỉ quản lý đơn vị được sửa lịch và nội dung.</p>}<div className="exp-panels" role="group" aria-label="Chức năng đối tác">{panels.map(([key, label]) =>
    <button type="button" className={'button ' + (key === panel ? 'primary' : 'outline')} aria-pressed={key === panel} key={key} onClick={() => setPanel(key)}>{label}</button>)}</div>
    {panel === 'calendar' && <section className="surface"><p className="eyebrow">LỊCH HOẠT ĐỘNG</p><h2><CalendarDays size={21} /> Lịch theo trải nghiệm</h2>
      <LoadState {...experiences} retry={experiences.reload} />
      {experiences.data?.length === 0 && <Empty title="Chưa có trải nghiệm để xếp lịch.">{canEdit && <button className="button outline" onClick={() => setPanel('content')}>Tạo trải nghiệm</button>}</Empty>}
      {experience && <><label>Trải nghiệm<select value={experience.traiNghiemId} onChange={e => { setSelected(Number(e.target.value)); setTargetDay(undefined) }}>
        {experiences.data?.map(x => <option key={x.traiNghiemId} value={x.traiNghiemId}>{x.ten}</option>)}</select></label>
        <p className="exp-hint">Tất cả giờ hiển thị theo giờ Việt Nam (UTC+7). Chọn ngày để xem hoặc thêm suất.</p>
        {path && <PartnerCalendar key={path} path={path} duration={experience.thoiLuongPhut} canEdit={canEdit} initialDay={targetDay} />}
      </>}
    </section>}
    {panel === 'content' && <><LoadState {...experiences} retry={experiences.reload} /><PartnerExperienceEditor id={id} experiences={experiences.data} reload={experiences.reload} canEdit={canEdit} /></>}
    {panel === 'requests' && <PartnerInbox id={id} openSlot={b => { setSelected(b.traiNghiemId); setTargetDay(dayOf(b.batDauUtc)); setPanel('calendar') }} />}
  </>
}

function PartnerInbox({ id, openSlot }: { id: number; openSlot: (b: PartnerBooking) => void }) {
  const [page, setPage] = useState(1)
  const [opened, setOpened] = useState<number>()
  const list = useResource<Page<PartnerBooking>>(`/doi-tac/${id}/yeu-cau?trang=${page}`)
  const [saved, setSaved] = useState('')
  return <section className="surface"><p className="eyebrow">KHÁCH THAM GIA</p><h2><Ticket size={21} /> Yêu cầu của khách</h2>
    <LoadState {...list} retry={list.reload} /><Feedback message={saved} />
    {list.data?.muc.length === 0 && <Empty title={page === 1 ? 'Chưa có yêu cầu tham gia.' : 'Không còn yêu cầu ở trang này.'} />}
    {list.data?.muc.map(b => <article key={b.yeuCauId} className="exp-inbox-row"><header className="exp-ticket-head"><small className="eyebrow">YÊU CẦU #{b.yeuCauId}</small><Status value={b.trangThai} /></header>
      <h3>{b.tenTraiNghiem}</h3><div className="exp-facts"><span><CalendarDays size={16} /> {vnDateTime(b.batDauUtc)} (giờ Việt Nam)</span><span><UsersRound size={16} /> {b.hoTen} · {b.soNguoi} khách</span></div>
      <p className="exp-note"><strong>Ghi chú của khách:</strong> {b.ghiChu || 'Không có ghi chú.'}</p>
      <div className="inline"><button className="button outline" onClick={() => openSlot(b)}>Xem ngày trên lịch</button>
        {['CHO_XAC_NHAN', 'DA_XAC_NHAN'].includes(b.trangThai) && <button className="button primary" aria-expanded={b.yeuCauId === opened} onClick={() => { setOpened(opened === b.yeuCauId ? undefined : b.yeuCauId); setSaved('') }}>{opened === b.yeuCauId ? 'Đóng xử lý' : 'Xử lý yêu cầu'}</button>}</div>
      {opened === b.yeuCauId && <ProcessRequest booking={b} reload={list.reload}
        saved={() => { setOpened(undefined); setSaved(`Đã cập nhật yêu cầu #${b.yeuCauId}.`); list.reload() }} />}
    </article>)}
    {list.data && <Pager page={page} size={list.data.kichThuoc} total={list.data.tong} label="Trang yêu cầu của khách"
      change={next => { setPage(next); setOpened(undefined); setSaved('') }} />}
  </section>
}

function ProcessRequest({ booking: b, reload, saved }: { booking: PartnerBooking; reload: () => void; saved: () => void }) {
  const [choice, setChoice] = useState('')
  const action = useAction()
  const now = useBookingClock()
  const unavailable = b.trangThaiLich !== 'MO' ? 'Suất không mở.'
    : instant(b.batDauUtc).getTime() <= now ? 'Suất đã bắt đầu.'
    : b.soNguoi > b.soChoCon ? 'Suất không đủ chỗ cho nhóm.' : ''
  const options = b.trangThai === 'CHO_XAC_NHAN'
    ? [...(!unavailable ? [['DA_XAC_NHAN', 'Xác nhận đặt chỗ']] : []), ['TU_CHOI', 'Từ chối yêu cầu']]
    : b.trangThai === 'DA_XAC_NHAN' ? [...(instant(b.ketThucUtc).getTime() <= now ? [['DA_THAM_GIA', 'Đánh dấu đã tham gia']] : []), ['DA_HUY', 'Hủy vé đã xác nhận']] : []
  const label = options.find(([value]) => value === choice)?.[1]
  return <form className="form-stack exp-confirm" onSubmit={e => {
    e.preventDefault(); if (!label || action.busy) return
    void action.run(async () => { await api(`/yeu-cau-tham-gia/${b.yeuCauId}/trang-thai`, 'PUT', { trangThaiMoi: choice }); saved() }, '')
  }}>
    <small>Suất #{b.lichTraiNghiemId} · {timeRange({ ...b, trangThai: b.trangThaiLich })} · {slotStates[b.trangThaiLich]} · Còn {b.soChoCon}/{b.sucChua} chỗ</small>
    {b.trangThai === 'CHO_XAC_NHAN' && unavailable && <small>{unavailable} Không thể xác nhận yêu cầu.</small>}
    <button className="button quiet" type="button" disabled={action.busy} onClick={reload}>Tải lại tình trạng chỗ</button>
    {b.trangThai === 'DA_XAC_NHAN' && <small>Chỉ đánh dấu đã tham gia sau khi suất kết thúc.</small>}
    <label>Thao tác cho yêu cầu #{b.yeuCauId}<select value={choice} onChange={e => setChoice(e.target.value)} required disabled={action.busy}>
      <option value="">Chọn thao tác</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
    {['DA_HUY', 'TU_CHOI'].includes(choice) && <small>Yêu cầu sẽ kết thúc. Khách cần đặt lại nếu muốn tham gia.</small>}
    <button className="button primary" disabled={!label || action.busy}>{action.busy ? 'Đang cập nhật…' : 'Áp dụng' + (label ? ': ' + label : '')}</button><Feedback error={action.error} />
  </form>
}
