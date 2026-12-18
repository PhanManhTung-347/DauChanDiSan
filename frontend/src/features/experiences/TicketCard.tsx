import { useState } from 'react'
import {
  Building2, CalendarDays, Clock, Compass, ExternalLink, Landmark,
  MapPin, Phone, Star, Ticket, UsersRound, Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import { money } from '../../shared/format'
import { useAction } from '../../shared/hooks'
import { Feedback, Status } from '../../shared/ui'
import { experienceIllustration } from './experienceMedia'
import {
  bookingTimingBadge,
  canMemberCancel,
  formatDurationMinutes,
  resolveBookingCover,
  vnBookingTimeRange,
  vnDateTime,
  vnShortDate,
  vnTime,
} from './bookingModel'
import type { MemberBooking } from './bookingModel'

type Props = {
  booking: MemberBooking
  now: number
  onChanged: () => void
}

export function TicketCard({ booking: b, now, onChanged }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [cancelled, setCancelled] = useState(false)
  const [failedSrc, setFailedSrc] = useState<string>()
  const action = useAction()

  const effectiveStatus = cancelled ? 'DA_HUY' : b.trangThai
  const showCancel = !cancelled && canMemberCancel(b, now)
  const illustration = b.slugTraiNghiem ? experienceIllustration(b.slugTraiNghiem)?.src : null
  const coverSrc = resolveBookingCover(b, illustration)
  const hasImage = !!coverSrc && failedSrc !== coverSrc
  const durationLabel = formatDurationMinutes(b.thoiLuongPhut)
  const timingLabel = bookingTimingBadge({ ...b, trangThai: effectiveStatus }, now)
  const experienceLink = b.slugTraiNghiem ? '/trai-nghiem/' + encodeURIComponent(b.slugTraiNghiem) : null
  const heritageLink = b.slugDiSan ? '/di-san/' + encodeURIComponent(b.slugDiSan) : null
  const totalEstimate = b.donGiaDuKien == null ? 'Liên hệ đối tác' : money(b.donGiaDuKien * b.soNguoi)

  async function confirmCancel() {
    await action.run(async () => {
      if (!canMemberCancel(b)) throw new Error('Suất đã bắt đầu, bạn không thể hủy vé này.')
      await api(`/yeu-cau-tham-gia/${b.yeuCauId}/trang-thai`, 'PUT', { trangThaiMoi: 'DA_HUY' })
      setCancelled(true)
      setConfirming(false)
      onChanged()
    }, 'Đã hủy yêu cầu tham gia.')
  }

  return (
    <article className={`tk-ticket state-${effectiveStatus.toLowerCase()}`}>
      <div className="tk-media">
        {hasImage ? (
          <img
            loading="lazy"
            src={coverSrc}
            alt={b.tenTraiNghiem}
            onError={() => setFailedSrc(coverSrc)}
          />
        ) : (
          <div className="tk-media-fallback" aria-hidden="true">
            <Compass size={34} strokeWidth={1.25} />
            <span>{b.tenDiSan ?? b.tenTraiNghiem}</span>
          </div>
        )}
        <span className="tk-media-tag">
          <Ticket size={12} /> VÉ #{b.yeuCauId}
        </span>
        {(b.tenTinhThanh || b.tenDiSan) && (
          <div className="tk-media-place">
            <MapPin size={13} />
            <span>{b.tenTinhThanh ?? b.tenDiSan}</span>
          </div>
        )}
      </div>

      <div className="tk-body">
        <header className="tk-body-head">
          <div className="tk-heritage-crumb">
            <Landmark size={13} />
            {b.tenDiSan ? (
              heritageLink
                ? <Link to={heritageLink}>{b.tenDiSan}</Link>
                : <span>{b.tenDiSan}</span>
            ) : (
              <span>TRẢI NGHIỆM DI SẢN</span>
            )}
          </div>
          <Status value={effectiveStatus} />
        </header>

        <h2 className="tk-title">
          {experienceLink
            ? <Link to={experienceLink}>{b.tenTraiNghiem}</Link>
            : b.tenTraiNghiem}
        </h2>

        <div className="tk-facts-grid">
          <div className="tk-fact">
            <CalendarDays size={16} />
            <div>
              <small>Thời gian (giờ Việt Nam)</small>
              <strong>{vnBookingTimeRange(b.batDauUtc, b.ketThucUtc)}</strong>
              {durationLabel && <span className="tk-fact-sub">Thời lượng dự kiến: {durationLabel}</span>}
            </div>
          </div>

          <div className="tk-fact">
            <UsersRound size={16} />
            <div>
              <small>Số khách & tạm tính</small>
              <strong>{b.soNguoi} khách · {totalEstimate}</strong>
              {b.donGiaDuKien != null && b.soNguoi > 1 && (
                <span className="tk-fact-sub">{money(b.donGiaDuKien)} / khách</span>
              )}
            </div>
          </div>

          {b.diaDiemTapTrung && (
            <div className="tk-fact">
              <MapPin size={16} />
              <div>
                <small>Điểm tập trung</small>
                <strong>{b.diaDiemTapTrung}</strong>
              </div>
            </div>
          )}

          {b.tenDoiTac && (
            <div className="tk-fact">
              <Building2 size={16} />
              <div>
                <small>Đơn vị tổ chức</small>
                <strong>{b.tenDoiTac}</strong>
                {b.dienThoaiDoiTac && (
                  <span className="tk-fact-sub">
                    <Phone size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                    <a href={`tel:${b.dienThoaiDoiTac.replace(/\s+/g, '')}`}>{b.dienThoaiDoiTac}</a>
                  </span>
                )}
              </div>
            </div>
          )}

          {!b.diaDiemTapTrung && !b.tenDoiTac && (
            <div className="tk-fact">
              <Wallet size={16} />
              <div>
                <small>Mã suất trải nghiệm</small>
                <strong>Suất #{b.lichTraiNghiemId}</strong>
              </div>
            </div>
          )}
        </div>

        {b.ghiChu && (
          <p className="tk-note">
            <strong>Ghi chú đã gửi:</strong> {b.ghiChu}
          </p>
        )}

        {confirming && showCancel && (
          <div className="tk-cancel-box" role="region" aria-label={`Xác nhận hủy yêu cầu ${b.yeuCauId}`}>
            <p>
              Hủy yêu cầu #{b.yeuCauId} cho {b.soNguoi} khách? Muốn tham gia lại, bạn sẽ cần gửi yêu cầu mới.
            </p>
            <div className="inline">
              <button
                type="button"
                className="button primary tk-btn-compact"
                disabled={action.busy}
                onClick={() => void confirmCancel()}
              >
                {action.busy ? 'Đang hủy…' : 'Xác nhận hủy'}
              </button>
              <button
                type="button"
                className="button outline tk-btn-compact"
                disabled={action.busy}
                onClick={() => setConfirming(false)}
              >
                Giữ yêu cầu
              </button>
            </div>
          </div>
        )}

        <Feedback error={action.error} message={action.message} />

        <footer className="tk-timestamps">
          <span>Gửi yêu cầu: {vnDateTime(b.taoLucUtc)}</span>
          {b.xuLyLucUtc && <span>Cập nhật: {vnDateTime(b.xuLyLucUtc)}</span>}
        </footer>
      </div>

      <aside className="tk-stub" aria-label={`Cuống vé #${b.yeuCauId}`}>
        <div className="tk-stub-top">
          <div className="tk-stub-code">
            <small>CUỐNG VÉ</small>
            <strong>#{b.yeuCauId}</strong>
          </div>

          <div className="tk-slot-box">
            <span className="tk-slot-time">{vnTime(b.batDauUtc)}</span>
            <span className="tk-slot-date">{vnShortDate(b.batDauUtc)}</span>
            <span className="tk-slot-meta">Suất #{b.lichTraiNghiemId} · {b.soNguoi} khách</span>
          </div>

          {timingLabel && (
            <span className="tk-timing-pill">
              <Clock size={12} /> {timingLabel}
            </span>
          )}
        </div>

        <div className="tk-stub-actions">
          {b.trangThai === 'DA_THAM_GIA' && (
            b.slugDanhGia ? (
              <div className="tk-review-card">
                {b.soSaoDanhGia != null && (
                  <span className="tk-review-stars">
                    <Star size={14} /> Đã đánh giá {b.soSaoDanhGia}/5
                  </span>
                )}
                <Link
                  className="button primary tk-btn-compact"
                  to={'/trai-nghiem/' + encodeURIComponent(b.slugDanhGia) + '#danh-gia'}
                >
                  {b.soSaoDanhGia != null ? 'Xem / sửa đánh giá' : 'Đánh giá trải nghiệm này'}
                </Link>
              </div>
            ) : (
              <small className="tk-stub-note">Trải nghiệm không còn mở để đánh giá.</small>
            )
          )}

          {b.trangThai === 'DA_THAM_GIA' && (
            <Link className="tk-detail-link" to="/ho-chieu">Xem hộ chiếu di sản <ExternalLink size={13} /></Link>
          )}

          {showCancel && !confirming && (
            <button
              type="button"
              className="button outline tk-btn-compact"
              onClick={() => setConfirming(true)}
            >
              Hủy yêu cầu
            </button>
          )}

          {!showCancel && !cancelled && ['DA_XAC_NHAN', 'CHO_XAC_NHAN'].includes(b.trangThai) && (
            <small className="tk-stub-note">Đã đến giờ bắt đầu, không thể tự hủy yêu cầu.</small>
          )}

          {experienceLink && (
            <Link className="tk-detail-link" to={experienceLink}>
              Xem chi tiết trải nghiệm <ExternalLink size={13} />
            </Link>
          )}
        </div>
      </aside>
    </article>
  )
}
