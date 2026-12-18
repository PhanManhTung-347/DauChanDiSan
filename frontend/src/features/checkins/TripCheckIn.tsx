import { useRef, useState } from 'react'
import { ArrowLeft, BookOpen, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import { today, vnDate } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { Feedback, LoadState } from '../../shared/ui'
import type { CheckInEligibility, CheckInItem, CheckInReceipt, CheckInSummary } from './checkin-types'
import { journalUrl, positiveId, tripUrl, type TripContext } from './trip-context'

type SummaryResource = ReturnType<typeof useResource<CheckInSummary>>

export function useTripCheckIn(params: URLSearchParams, summary: SummaryResource,
  eligibility?: CheckInEligibility, receipt?: CheckInReceipt, history?: CheckInItem[]) {
  const requested = params.has('hanhTrinhId') || params.has('diemHanhTrinhId')
  const tripId = positiveId(params.get('hanhTrinhId'))
  const pointId = positiveId(params.get('diemHanhTrinhId'))
  const heritageId = positiveId(params.get('diSanId'))
  const path = requested && tripId && pointId && heritageId ? `/hanh-trinh/${tripId}` : null
  const trip = useResource<TripContext>(path)
  const point = trip.data?.diem.find(p => p.diemHanhTrinhId === pointId)
  const action = useAction()
  const linking = useRef(false)
  const panelRef = useRef<HTMLElement>(null)
  const [linked, setLinked] = useState<number>()
  const [pending, setPending] = useState<number>()
  const error = !path ? 'Liên kết thiếu mã di sản, hành trình hoặc điểm dừng hợp lệ.'
    : trip.data && (!point || point.diSanId !== heritageId) ? 'Điểm dừng không khớp với di sản trong hành trình.'
    : trip.data && trip.data.hanhTrinh.trangThai !== 'DANG_DI' ? 'Chỉ có thể xác thực điểm dừng khi hành trình đang đi.'
    : trip.data && !trip.data.hanhTrinh.phienBan ? 'Không đọc được phiên bản hành trình.' : ''
  const valid = !!trip.data && !error
  const linkedId = linked ?? point?.checkInId
  const todayId = requested ? eligibility?.checkInHomNayId
    ?? summary.data?.checkInHomNay?.find(c => c.diSanId === heritageId)?.checkInId
    ?? history?.find(c => c.diSanId === heritageId && c.ngayDiaPhuong === today())?.checkInId : undefined
  const existingId = pending ?? receipt?.checkInId ?? todayId
  const alreadyChecked = eligibility?.daCheckInHomNay || summary.data?.daCheckInHomNayIds?.includes(heritageId ?? 0)
  const canStart = !requested || (valid && !!summary.data && !alreadyChecked && !existingId && !linkedId)

  async function link(checkInId: number, retry = false) {
    if (linking.current || !valid || !path || !checkInId || linkedId) return
    linking.current = true
    setPending(checkInId)
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: 'center' }))
    try {
      await action.run(async () => {
        // A timed-out PUT may already have committed. Re-read the trip before retrying.
        const current = retry ? await api<TripContext>(path) : trip.data!
        const stop = current.diem.find(p => p.diemHanhTrinhId === pointId)
        if (!stop || stop.diSanId !== heritageId) throw new Error('Điểm dừng đã thay đổi. Hãy mở lại hành trình.')
        if (stop.checkInId !== checkInId) {
          if (stop.checkInId) throw new Error('Điểm dừng đã gắn với một check-in khác.')
          if (current.hanhTrinh.trangThai !== 'DANG_DI' || !current.hanhTrinh.phienBan) {
            throw new Error('Hành trình không còn ở trạng thái đang đi hoặc thiếu phiên bản.')
          }
          await api(`${path}/diem/${pointId}/tien-do`, 'PUT', {
            phienBan: current.hanhTrinh.phienBan, trangThai: 'XAC_THUC', checkInId,
          })
        }
        setLinked(checkInId)
      })
    } finally {
      linking.current = false
    }
  }

  const panel = requested && <section ref={panelRef} className="ci-surface ci-step-card" aria-label="Điểm dừng trong hành trình">
    <div className="ci-step-header">
      <div>
        <p className="ci-kicker">Hành trình · {trip.data?.hanhTrinh.tieuDe ?? 'Xác thực điểm dừng'}</p>
        {point && <h2><MapPin size={18} /> {point.ten} · {vnDate(point.ngayDuKien)}</h2>}
      </div>
      <Link className="button outline" to={tripUrl(tripId)}><ArrowLeft size={16} /> Về hành trình</Link>
    </div>
    <LoadState {...trip} retry={trip.reload} />
    {error && <Feedback error={error} />}
    {valid && <>
      {linkedId ? <Feedback message="Đã xác thực điểm dừng bằng check-in của bạn." />
        : existingId ? <>
          {action.busy ? <p role="status">Đã lưu check-in. Đang cập nhật hành trình…</p>
            : action.error ? <Feedback error={`Check-in đã lưu, nhưng chưa xác nhận được liên kết với hành trình. ${action.error}`} />
            : <p>Bạn đã check-in tại đây hôm nay. Dùng dấu đã lưu để xác thực, không cần lấy lại GPS.</p>}
          {!action.busy && <button type="button" className="button primary" onClick={() => void link(existingId, !!action.error)}>
            {action.error ? 'Thử lại liên kết, không check-in lại' : 'Gắn check-in hôm nay vào hành trình'}
          </button>}
        </> : <>
          <LoadState {...summary} retry={summary.reload} />
          {alreadyChecked ? <><p>Đã có check-in hôm nay. Tải lại để lấy dấu đã lưu.</p>
            <button className="button outline" type="button" onClick={summary.reload}>Tải lại check-in</button></>
            : <p>Sau khi xác nhận GPS, check-in sẽ tự động được gắn vào điểm dừng này.</p>}
        </>}
      <div className="inline">
        {(linkedId || existingId) && <Link className="ci-inline-link" to={`/check-in?checkInId=${linkedId ?? existingId}`}>Xem check-in đã lưu</Link>}
        {linkedId && <Link className="button primary" to={journalUrl(tripId, pointId, linkedId)}><BookOpen size={16} /> Viết sổ tay hành trình</Link>}
      </div>
    </>}
    {!valid && !trip.loading && <Link className="ci-inline-link" to="/check-in">Check-in ngoài hành trình</Link>}
  </section>

  return { requested, canStart, panel, link, heritageId }
}
