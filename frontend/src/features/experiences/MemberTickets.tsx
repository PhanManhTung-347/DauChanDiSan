import { useState } from 'react'
import { ArrowRight, Compass, RefreshCw, Ticket } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { qs } from '../../shared/api'
import { useResource } from '../../shared/hooks'
import { Empty, LoadState } from '../../shared/ui'
import {
  bookingStatusFilters,
  hasNextBookingPage,
  summarizeBookingCounts,
} from './bookingModel'
import type { BookingCount, BookingStatusFilter, MemberBooking } from './bookingModel'
import { useBookingClock } from './useBookingClock'
import { TicketCard } from './TicketCard'
import { CommunityLinks } from '../missions/CommunityLinks'
import './experiences.css'
import './member-tickets.css'

export function BookingsPage() {
  const [params, setParams] = useSearchParams()
  const rawStatus = params.get('trangThai') ?? ''
  const statusFilter: BookingStatusFilter = bookingStatusFilters.find(([key]) => key === rawStatus)?.[0] ?? ''
  const [page, setPage] = useState(1)
  const now = useBookingClock()
  const [passportVersion, setPassportVersion] = useState(0)

  const list = useResource<MemberBooking[]>(
    '/yeu-cau-tham-gia/toi' + qs({ trang: page, trangThai: statusFilter || null }),
  )
  const counts = useResource<BookingCount[]>('/yeu-cau-tham-gia/toi/thong-ke')
  const summary = summarizeBookingCounts(counts.data)

  const activeTotal = statusFilter === ''
    ? summary.total
    : (counts.data ? (summary.byStatus[statusFilter] ?? 0) : undefined)
  const totalPages = activeTotal !== undefined ? Math.max(1, Math.ceil(activeTotal / 30)) : undefined
  const canGoNext = hasNextBookingPage(page, list.data?.length, activeTotal)

  function reloadAll() {
    list.reload()
    counts.reload()
    setPassportVersion(v => v + 1)
  }

  function changeStatus(next: BookingStatusFilter) {
    setPage(1)
    if (next) setParams({ trangThai: next })
    else setParams({})
  }

  return (
    <div className="tk-page">
      <header className="tk-hero">
        <div className="tk-hero-copy">
          <span className="tk-eyebrow"><span /> TÀI KHOẢN CỦA TÔI · VÍ VÉ TRẢI NGHIỆM</span>
          <h1>
            Ví vé trải nghiệm
            <span>Giữ trọn lịch hẹn, <em>chạm nhịp di sản.</em></span>
          </h1>
          <p>
            Theo dõi toàn bộ yêu cầu tham gia theo trạng thái. Bạn có thể xem điểm tập trung,
            liên hệ đối tác, gửi đánh giá sau khi tham gia, hoặc hủy yêu cầu chờ xác nhận và vé đã xác nhận trước giờ bắt đầu.
          </p>

          {summary.total !== undefined && (
            <div className="tk-hero-metrics" aria-label="Thống kê ví vé">
              <div className="tk-metric">
                <small>Tổng số vé</small>
                <strong>{summary.total}</strong>
              </div>
              <div className="tk-metric is-accent">
                <small>Đang hiệu lực</small>
                <strong>{summary.active}</strong>
              </div>
              <div className="tk-metric">
                <small>Đã tham gia</small>
                <strong>{summary.attended}</strong>
              </div>
            </div>
          )}

          <div className="tk-hero-actions">
            <Link className="button primary" to="/trai-nghiem">
              Khám phá trải nghiệm <ArrowRight size={16} />
            </Link>
          </div>
        </div>

        <div className="tk-hero-visual">
          <img
            src="/images/di-san/hoi-an.webp"
            alt="Phố cổ Hội An bên dòng sông Hoài"
            fetchPriority="high"
          />
          <span className="tk-hero-stamp" aria-hidden="true">
            <Compass size={26} strokeWidth={1.2} />
            <span>VÍ VÉ<br />DI SẢN</span>
          </span>
          <div className="tk-hero-caption">
            <Ticket size={16} />
            <div>
              <strong>Hành trình cùng nghệ nhân</strong>
              <small>XÁC NHẬN · ĐIỂM HẸN · ĐÁNH GIÁ</small>
            </div>
          </div>
        </div>
      </header>

      <CommunityLinks page="tickets" key={passportVersion} experienceIds={list.data?.map(b => b.traiNghiemId) ?? []} />

      <div className="tk-toolbar">
        <div className="tk-filters" role="group" aria-label="Lọc vé trải nghiệm theo trạng thái">
          {bookingStatusFilters.map(([key, label]) => {
            const count = key === '' ? summary.total : (counts.data ? (summary.byStatus[key] ?? 0) : undefined)
            return (
              <button
                key={key || 'all'}
                type="button"
                className="tk-filter-pill"
                aria-pressed={statusFilter === key}
                onClick={() => changeStatus(key)}
              >
                {label}
                {count !== undefined && <span>{count}</span>}
              </button>
            )
          })}
        </div>

        <button type="button" className="button quiet tk-btn-compact" onClick={reloadAll}>
          <RefreshCw size={14} /> Cập nhật
        </button>
      </div>

      <LoadState {...list} retry={reloadAll} />

      <div className="tk-list">
        {list.data?.map(booking => (
          <TicketCard
            key={booking.yeuCauId}
            booking={booking}
            now={now}
            onChanged={reloadAll}
          />
        ))}
      </div>

      {list.data?.length === 0 && (
        <Empty
          title={
            statusFilter
              ? 'Không có vé nào ở trạng thái này.'
              : page === 1
                ? 'Bạn chưa gửi yêu cầu tham gia.'
                : 'Không còn vé ở trang này.'
          }
        >
          <div className="inline">
            {statusFilter && (
              <button type="button" className="button outline tk-btn-compact" onClick={() => changeStatus('')}>
                Xem tất cả vé
              </button>
            )}
            <Link className="text-link" to="/trai-nghiem">Khám phá trải nghiệm</Link>
          </div>
        </Empty>
      )}

      {(page > 1 || canGoNext) && (
        <div className="tk-pager">
          <button
            type="button"
            className="button outline"
            disabled={page === 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
          >
            Trang trước
          </button>
          <span>
            {totalPages ? `Trang ${page} / ${totalPages}` : `Trang ${page}`}
          </span>
          <button
            type="button"
            className="button outline"
            disabled={!canGoNext}
            onClick={() => setPage(p => p + 1)}
          >
            Trang sau
          </button>
        </div>
      )}
    </div>
  )
}
