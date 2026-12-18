import { ArrowLeft, BookOpen } from 'lucide-react'
import { StampRewards } from './StampRewards'
import { Link } from 'react-router-dom'
import { vnDate } from '../../shared/format'
import { useResource } from '../../shared/hooks'
import { Cover, Feedback, LoadState, ProtectedPhoto } from '../../shared/ui'
import { formatDistance, formatVnTime, hasPrivatePhoto, type CheckInItem } from './checkin-types'
import { journalUrl, tripUrl, type TripContext } from './trip-context'

export function SavedCheckIn({ id }: { id?: number }) {
  const detail = useResource<CheckInItem>(id ? `/check-in/${id}` : null)
  const row = detail.data
  const tripId = row?.hanhTrinhId
  const trip = useResource<TripContext>(tripId ? `/hanh-trinh/${tripId}` : null)
  const point = trip.data?.diem.find(p => p.checkInId === id)
  return <div className="ci-page">
    <article className="ci-surface ci-step-card">
      <p className="ci-kicker">Hộ chiếu di sản · Dấu chân đã lưu</p>
      <h1>{row?.tenDiSan ?? 'Chi tiết check-in'}</h1>
      {!id && <Feedback error="Mã check-in không hợp lệ." />}
      <LoadState {...detail} retry={detail.reload} />
      {row && <>
        <div className="ci-picked-banner">
          <div className="ci-picked-cover"><Cover slug={row.slugDiSan ?? ''} path={row.anhBiaDiSan ?? undefined} alt={row.tenDiSan} /></div>
          <div className="ci-picked-info">
            <small>{[row.tinhThanh, row.loaiDiSan].filter(Boolean).join(' · ')}</small>
            <h3>{vnDate(row.ngayDiaPhuong ?? row.thoiGianUtc)} · {formatVnTime(row.thoiGianUtc)}</h3>
            <p>Cách tâm {formatDistance(row.khoangCachM)} · Bán kính {formatDistance(row.banKinhApDungM)}</p>
            {row.slugDiSan && <Link className="ci-inline-link" to={`/di-san/${row.slugDiSan}`}>Xem di sản</Link>}
          </div>
        </div>
        {row.ghiChu && <blockquote className="ci-stamp-quote">{row.ghiChu}</blockquote>}
        {hasPrivatePhoto(row.anhPath) && <div className="ci-stamp-photo"><ProtectedPhoto path={row.anhPath} alt={`Ảnh tại ${row.tenDiSan}`} /></div>}
        <StampRewards id={row.checkInId} />
        <LoadState {...trip} retry={trip.reload} />
        {trip.data && <p>Hành trình: <strong>{trip.data.hanhTrinh.tieuDe}</strong>{point && ` · ${point.ten}`}</p>}
      </>}
      <div className="inline">
        {tripId && <Link className="button outline" to={tripUrl(tripId)}><ArrowLeft size={16} /> Về hành trình</Link>}
        {row && !trip.loading && <Link className="button primary" to={journalUrl(tripId, point?.diemHanhTrinhId, row.checkInId)}><BookOpen size={16} /> Viết sổ tay</Link>}
        <Link className="button quiet" to="/check-in">Về hộ chiếu</Link>
      </div>
    </article>
  </div>
}
