import { useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Camera,
  CirclePlus,
  Compass,
  MapPin,
  Search,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { qs } from '../../shared/api'
import { money, today, vnDate } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { changeTripStatus } from './tripActions'
import { TripConfirmDialog } from './TripConfirmDialog'
import { Pager } from '../../shared/Pager'
import { Cover, LoadState, ProtectedPhoto } from '../../shared/ui'
import {
  tripDuration,
  TRIP_STATUS_LABELS,
  type TripListResponse,
  type TripStatus,
  type TripSummary,
} from './tripModel'

type FilterKey = 'ALL' | TripStatus

const STATUS_FILTERS: { id: FilterKey; label: string }[] = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'LEN_KE_HOACH', label: 'Đang lên kế hoạch' },
  { id: 'DANG_DI', label: 'Đang đi' },
  { id: 'HOAN_THANH', label: 'Hoàn thành' },
  { id: 'DA_HUY', label: 'Đã hủy' },
]

type Props = {
  onCreateNew: () => void
  onOpenTrip: (id: number, mode?: 'edit') => void
}

function isPrivateTripCover(path?: string | null): path is string {
  return !!path && !path.startsWith('demo/') && !path.startsWith('/images/')
}

function tripPublicCoverPath(trip: TripSummary): string | undefined {
  if (trip.anhBiaPath && trip.anhBiaPath.startsWith('/images/')) return trip.anhBiaPath
  if (trip.anhGoiYPath && !trip.anhGoiYPath.startsWith('demo/')) return trip.anhGoiYPath
  return undefined
}

export function TripListView({ onCreateNew, onOpenTrip }: Props) {
  const [statusFilter, setStatusFilter] = useState<FilterKey>('ALL')
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pending, setPending] = useState<{ trip: TripSummary; cancel: boolean }>()
  const action = useAction()

  const endpoint = '/hanh-trinh' + qs({
    trang: page,
    trangThai: statusFilter === 'ALL' ? undefined : statusFilter,
    q: query || undefined,
  })
  const trips = useResource<TripListResponse>(endpoint)
  const counts = trips.data?.demTrangThai
  const rows = trips.data?.muc ?? []

  function countFor(key: FilterKey): number {
    if (!counts) return key === 'ALL' ? (trips.data?.tong ?? 0) : 0
    switch (key) {
      case 'ALL': return counts.tatCa
      case 'LEN_KE_HOACH': return counts.lenKeHoach
      case 'DANG_DI': return counts.dangDi
      case 'HOAN_THANH': return counts.hoanThanh
      case 'DA_HUY': return counts.daHuy
    }
  }

  const totalStopsOnPage = rows.reduce((sum, trip) => sum + (trip.soDiem ?? 0), 0)
  const totalCheckInsOnPage = rows.reduce((sum, trip) => sum + (trip.soCheckIn ?? 0), 0)
  const hasFilter = statusFilter !== 'ALL' || query !== ''

  return (
    <div className="tp-page">
      <section className="tp-list-hero">
        <div className="tp-list-hero-copy">
          <p className="tp-eyebrow"><span /> NHỮNG ĐƯỜNG SẼ ĐI</p>
          <h1>
            Hành trình của tôi
            <span>Sắp xếp di sản, trải nghiệm, lưu trú &amp; ẩm thực <em>theo từng ngày</em></span>
          </h1>
          <p>
            Tạo lịch trình ngay từ danh mục, không cần lưu yêu thích trước. Khi lên đường, bạn có thể theo dõi tiến độ, check-in và viết nhật ký.
          </p>
          <div className="tp-hero-actions">
            <button type="button" className="tp-primary-btn" onClick={onCreateNew}>
              <CirclePlus size={18} /> Tạo hành trình mới
            </button>
            <Link className="tp-outline-btn" to="/tro-ly">
              <Sparkles size={17} /> Trợ lý hành trình AI
            </Link>
            <Link className="tp-ghost-link" to="/so-tay">
              <BookOpen size={16} /> Mở sổ tay
            </Link>
          </div>
        </div>

        <div className="tp-list-stats" aria-label="Tổng quan hành trình">
          <div className="tp-stat-tile">
            <small>TỔNG HÀNH TRÌNH</small>
            <strong>{counts?.tatCa ?? trips.data?.tong ?? 0}</strong>
            <span>Chuyến đi đã tạo</span>
          </div>
          <div className="tp-stat-tile">
            <small>ĐANG CHUẨN BỊ / ĐI</small>
            <strong>{(counts?.lenKeHoach ?? 0) + (counts?.dangDi ?? 0)}</strong>
            <span>{counts?.dangDi ?? 0} chuyến đang đi</span>
          </div>
          <div className="tp-stat-tile">
            <small>HOÀN THÀNH</small>
            <strong>{counts?.hoanThanh ?? 0}</strong>
            <span>Chuyến đã khép lại</span>
          </div>
          <div className="tp-stat-tile">
            <small>ĐIỂM &amp; CHECK-IN</small>
            <strong>{totalStopsOnPage}</strong>
            <span>{totalCheckInsOnPage} check-in đã gắn</span>
          </div>
        </div>
      </section>

      <section className="tp-library" aria-label="Danh sách hành trình đã lưu">
        <div className="tp-toolbar">
          <div className="tp-filters" role="group" aria-label="Lọc theo trạng thái hành trình">
            {STATUS_FILTERS.map(filter => {
              const active = statusFilter === filter.id
              return (
                <button
                  type="button"
                  key={filter.id}
                  aria-pressed={active}
                  onClick={() => {
                    setStatusFilter(filter.id)
                    setPage(1)
                  }}
                >
                  {filter.label}
                  <span>{countFor(filter.id)}</span>
                </button>
              )
            })}
          </div>

          <form
            className="tp-list-search"
            onSubmit={event => {
              event.preventDefault()
              setQuery(searchInput.trim())
              setPage(1)
            }}
          >
            <label className="tp-search-field">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={searchInput}
                maxLength={100}
                aria-label="Tìm theo tên hoặc ghi chú hành trình"
                placeholder="Tìm hành trình…"
                onChange={event => {
                  const val = event.target.value
                  setSearchInput(val)
                  if (!val.trim() && query) {
                    setQuery('')
                    setPage(1)
                  }
                }}
              />
            </label>
          </form>
        </div>

        <div className="tp-result-bar">
          <span role="status">
            {trips.data
              ? `${trips.data.tong} hành trình${statusFilter !== 'ALL' ? ` · ${TRIP_STATUS_LABELS[statusFilter]}` : ''}${query ? ` · khớp “${query}”` : ''}`
              : 'Đang tải danh sách hành trình…'}
          </span>
          {hasFilter && (
            <button
              type="button"
              className="tp-text-btn"
              onClick={() => {
                setStatusFilter('ALL')
                setSearchInput('')
                setQuery('')
                setPage(1)
              }}
            >
              <X size={14} /> Xóa bộ lọc
            </button>
          )}
        </div>

        <LoadState {...trips} retry={trips.reload} />

        {!trips.loading && !trips.error && rows.length === 0 && (
          <div className="tp-empty-card">
            <Compass size={32} strokeWidth={1.3} aria-hidden="true" />
            {hasFilter ? (
              <>
                <h3>Không có hành trình phù hợp bộ lọc</h3>
                <p>Thử chuyển sang trạng thái khác hoặc xóa từ khóa tìm kiếm.</p>
                <div className="tp-empty-actions">
                  <button
                    type="button"
                    className="tp-outline-btn"
                    onClick={() => {
                      setStatusFilter('ALL')
                      setSearchInput('')
                      setQuery('')
                      setPage(1)
                    }}
                  >
                    Xem tất cả hành trình
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3>Bạn chưa có hành trình nào</h3>
                <p>Bắt đầu tự xếp lịch trình theo ngày hoặc để trợ lý AI gợi ý chuyến đi phù hợp.</p>
                <div className="tp-empty-actions">
                  <button type="button" className="tp-primary-btn" onClick={onCreateNew}>
                    <CirclePlus size={17} /> Tạo hành trình đầu tiên
                  </button>
                  <Link className="tp-outline-btn" to="/tro-ly">
                    <Sparkles size={16} /> Nhờ trợ lý AI gợi ý
                  </Link>
                </div>
              </>
            )}
          </div>
        )}

        {rows.length > 0 && (
          <div className="tp-list-grid">
            {rows.map(trip => {
              const days = tripDuration(trip.ngayBatDau, trip.ngayKetThuc)
              const privateCover = isPrivateTripCover(trip.anhBiaPath) ? trip.anhBiaPath : undefined
              const publicCover = tripPublicCoverPath(trip)
              const statusKey = trip.trangThai as TripStatus
              const statusLabel = TRIP_STATUS_LABELS[statusKey] ?? trip.trangThai
              const stopsCount = trip.soDiem ?? 0
              const checkInsCount = trip.soCheckIn ?? 0
              const journalsCount = trip.soNhatKy ?? 0
              const estimatedCost = trip.tamTinhVnd ?? 0
              const plan = statusKey === 'LEN_KE_HOACH'
              const live = statusKey === 'DANG_DI'
              const completed = statusKey === 'HOAN_THANH'
              const done = trip.soDaDi ?? 0

              return (
                <article className="tp-trip-card" key={trip.hanhTrinhId}>
                  <div className="tp-trip-cover">
                    {privateCover
                      ? <ProtectedPhoto path={privateCover} alt="" />
                      : <Cover slug={trip.slugGoiY ?? ''} path={publicCover} alt="" />}
                    <span className={'tp-status-badge status-' + trip.trangThai.toLowerCase()}>
                      {statusLabel}
                    </span>
                    <span className="tp-duration-badge">{days} ngày</span>
                    <span className="tp-cover-caption">
                      {trip.diemDauTien
                        ? `Khởi đầu: ${trip.diemDauTien}`
                        : `${vnDate(trip.ngayBatDau)} – ${vnDate(trip.ngayKetThuc)}`}
                    </span>
                  </div>

                  <div className="tp-trip-body">
                    <div className="tp-trip-dates">
                      <CalendarDays size={14} aria-hidden="true" />
                      <span>{vnDate(trip.ngayBatDau)} – {vnDate(trip.ngayKetThuc)}</span>
                    </div>

                    <h3>{trip.tieuDe}</h3>

                    {trip.moTa && <p className="tp-trip-desc">{trip.moTa}</p>}

                    <dl className="tp-trip-metrics">
                      <div>
                        <dt><MapPin size={13} aria-hidden="true" /> Điểm đến</dt>
                        <dd>{stopsCount}</dd>
                      </div>
                      <div>
                        <dt><Camera size={13} aria-hidden="true" /> Check-in</dt>
                        <dd>{checkInsCount}</dd>
                      </div>
                      <div>
                        <dt><BookOpen size={13} aria-hidden="true" /> Sổ tay</dt>
                        <dd>{journalsCount}</dd>
                      </div>
                      <div>
                        <dt><Wallet size={13} aria-hidden="true" /> Dự kiến</dt>
                        <dd>{estimatedCost > 0
                          ? money(estimatedCost)
                          : (trip.soDiem ?? 0) > 0 && (trip.soDiemChuaCoGia ?? 0) === 0
                            ? 'Miễn phí'
                            : 'Chưa có giá'}</dd>
                      </div>
                    </dl>

                    {(live || completed) && <div className="tp-card-progress">
                      <strong>{done}/{stopsCount} điểm đã đi</strong>
                      <div className="tp-progress-track"><div className="tp-progress-fill" style={{width: (stopsCount ? done / stopsCount * 100 : 0) + '%'}} /></div>
                      {live && <span>{trip.diemTiepTheo ? 'Tiếp theo: ' + trip.diemTiepTheo : 'Không còn điểm chờ ghé'}</span>}
                    </div>}
                    {plan && today() === trip.ngayBatDau && <small>Hôm nay là ngày khởi hành dự kiến.</small>}
                    <div className="tp-card-footer tp-stage-footer">
                      <button type="button" className="tp-card-action"
                        onClick={() => plan && stopsCount ? setPending({trip, cancel: false}) : onOpenTrip(trip.hanhTrinhId)}>
                        <span>{plan ? stopsCount ? 'Bắt đầu hành trình' : 'Thêm điểm đến' : live ? 'Tiếp tục hành trình' : completed ? 'Xem lại kỷ niệm' : 'Xem kế hoạch đã hủy'}</span>
                        <ArrowRight size={16} />
                      </button>
                      <div className="tp-stage-secondary">
                        {(plan || live) && <button type="button" className="tp-text-btn" onClick={() => onOpenTrip(trip.hanhTrinhId, 'edit')}>Chỉnh sửa kế hoạch</button>}
                        {plan ? <button type="button" className="tp-text-btn" onClick={() => setPending({trip, cancel: true})}>Hủy chuyến</button>
                          : <Link className="tp-card-sublink" to={'/so-tay?hanhTrinhId=' + trip.hanhTrinhId}><BookOpen size={15} /> Sổ tay</Link>}
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {pending && <TripConfirmDialog open title={pending.cancel ? 'Hủy chuyến đi?' : 'Sẵn sàng lên đường?'}
          busy={action.busy} confirmLabel={pending.cancel ? 'Hủy chuyến' : 'Bắt đầu hành trình'} danger={pending.cancel}
          onCancel={() => setPending(undefined)} onConfirm={() => void action.run(async () => {
            await changeTripStatus(pending.trip, pending.cancel ? 'DA_HUY' : 'DANG_DI')
            setPending(undefined)
            if (pending.cancel) trips.reload()
            else onOpenTrip(pending.trip.hanhTrinhId)
          }, '')}>
          <p><strong>{pending.trip.tieuDe}</strong> · {pending.trip.soDiem} điểm · {vnDate(pending.trip.ngayBatDau)} – {vnDate(pending.trip.ngayKetThuc)}</p>
          {pending.cancel ? <p>Bạn có thể khôi phục sau. Vé trải nghiệm không bị hủy theo.</p> : <>
            {today() < pending.trip.ngayBatDau && <p>Bạn đang bắt đầu sớm hơn dự kiến.</p>}
            <p>Chuyển sang chế độ đồng hành để chỉ đường, check-in và theo dõi tiến độ.</p>
          </>}
          <LoadState error={action.error} retry={() => { setPending(undefined); trips.reload() }} />
        </TripConfirmDialog>}
        {trips.data && (
          <Pager
            page={trips.data.trang}
            total={trips.data.tong}
            size={trips.data.kichThuoc}
            change={setPage}
            label="Trang hành trình của tôi"
          />
        )}
      </section>
    </div>
  )
}
