import { useState } from 'react'
import { CalendarDays, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import { money } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { Empty, Feedback, LoadState, PageTitle, Status } from '../../shared/ui'
import { canMemberCancel, vnDateTime } from './bookingModel'
import type { MemberBooking } from './bookingModel'
import { useBookingClock } from './useBookingClock'
import './experiences.css'

export function BookingsPage() {
  const [page, setPage] = useState(1)
  const now = useBookingClock()
  const list = useResource<MemberBooking[]>(`/yeu-cau-tham-gia/toi?trang=${page}`)
  return <><PageTitle eyebrow="TÀI KHOẢN CỦA TÔI" title="Vé trải nghiệm" text="Theo dõi yêu cầu đã gửi. Bạn có thể hủy yêu cầu chờ xác nhận hoặc vé đã xác nhận trước giờ bắt đầu." />
    <LoadState {...list} retry={list.reload} />
    {list.data?.map(b => <MemberTicket key={b.yeuCauId} booking={b} now={now} reload={list.reload} />)}
    {list.data?.length === 0 && <Empty title={page === 1 ? 'Bạn chưa gửi yêu cầu tham gia.' : 'Không còn vé ở trang này.'}><Link className="text-link" to="/trai-nghiem">Khám phá trải nghiệm</Link></Empty>}
    {(page > 1 || list.data?.length === 30) && <div className="pager"><button className="button outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button>
      <span>Trang {page}</span><button className="button outline" disabled={list.data?.length !== 30 || page >= 5000} onClick={() => setPage(page + 1)}>Trang sau</button></div>}
  </>
}

function MemberTicket({ booking: b, now, reload }: { booking: MemberBooking; now: number; reload: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const [cancelled, setCancelled] = useState(false)
  const action = useAction()
  const showCancel = !cancelled && canMemberCancel(b, now)
  return <article className="exp-ticket surface">
    <header className="exp-ticket-head"><small className="eyebrow">YÊU CẦU #{b.yeuCauId}</small><Status value={cancelled ? 'DA_HUY' : b.trangThai} /></header>
    <h2>{b.tenTraiNghiem}</h2>
    <div className="exp-facts"><span><CalendarDays size={16} /> {vnDateTime(b.batDauUtc)} (giờ Việt Nam)</span><span><UsersRound size={16} /> {b.soNguoi} khách</span></div>
    <p>Tạm tính: <strong>{b.donGiaDuKien == null ? 'Liên hệ đối tác' : money(b.donGiaDuKien * b.soNguoi)}</strong></p>
    {b.ghiChu && <p className="exp-note"><strong>Ghi chú đã gửi:</strong> {b.ghiChu}</p>}
    {b.trangThai === 'DA_THAM_GIA' && (b.slugDanhGia
      ? <Link className="text-link" to={'/trai-nghiem/' + encodeURIComponent(b.slugDanhGia) + '#danh-gia'}>Đánh giá trải nghiệm này</Link>
      : <small>Trải nghiệm không còn mở để đánh giá.</small>)}
    {showCancel && (confirming ? <div className="exp-confirm">
      <p>Hủy yêu cầu #{b.yeuCauId} cho {b.soNguoi} khách? Muốn tham gia lại, bạn sẽ cần gửi yêu cầu mới.</p>
      <div className="inline"><button className="button primary" disabled={action.busy} onClick={() => void action.run(async () => {
        if (!canMemberCancel(b)) throw new Error('Suất đã bắt đầu, bạn không thể hủy vé này.')
        await api(`/yeu-cau-tham-gia/${b.yeuCauId}/trang-thai`, 'PUT', { trangThaiMoi: 'DA_HUY' })
        setCancelled(true); setConfirming(false); reload()
      }, 'Đã hủy yêu cầu tham gia.')}>
        {action.busy ? 'Đang hủy…' : 'Xác nhận hủy'}</button><button className="button outline" disabled={action.busy} onClick={() => setConfirming(false)}>Giữ yêu cầu</button></div>
    </div> : <button className="button outline" onClick={() => setConfirming(true)}>Hủy yêu cầu</button>)}
    {!showCancel && !cancelled && ['DA_XAC_NHAN', 'CHO_XAC_NHAN'].includes(b.trangThai) && <small>Đã đến giờ bắt đầu, không thể tự hủy yêu cầu.</small>}
    <Feedback error={action.error} message={action.message} />
  </article>
}
