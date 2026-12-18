import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BedDouble,
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Flag,
  Landmark,
  ListOrdered,
  Map as MapIcon,
  MapPinned,
  Navigation,
  PencilLine,
  RotateCcw,
  SkipForward,
  Sparkles,
  Ticket,
  Utensils,
  Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { qs } from '../../shared/api'
import { money, today, vnDate } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { Cover, Feedback, LoadState } from '../../shared/ui'
import { StopCommunityLink } from '../missions/CommunityLinks'
import type { Community } from '../missions/community'
import { addDays } from './proposal'
import { changeTripStatus, markStop } from './tripActions'
import { TripConfirmDialog } from './TripConfirmDialog'
import type { TripMapPoint } from './TripMap'
import {
  BOOKING_STATUS_LABELS,
  calcBudget,
  currentTripDay,
  dateDistance,
  effectiveStopProgress,
  formatBudget,
  formatShortDate,
  orderSavedPoints,
  pointKind,
  savedStop,
  STOP_KIND_LABELS,
  STOP_PROGRESS_LABELS,
  stopDetailPath,
  stopDirectionsUrl,
  stopManualActionLabel,
  summarizeProgress,
  tripDuration,
  visualStopProgress,
  type Journal,
  type SavedPoint,
  type StopKind,
  type TripDetail,
} from './tripModel'

const TripMap = lazy(() => import('./TripMap'))

const icons: Record<StopKind, typeof Landmark> = {
  DI_SAN: Landmark,
  TRAI_NGHIEM: Sparkles,
  LUU_TRU: BedDouble,
  AN_UONG: Utensils,
}

function formatClock(isoUtc?: string | null): string {
  if (!isoUtc) return ''
  const parsed = new Date(/(?:Z|[+-]\d\d:\d\d)$/i.test(isoUtc) ? isoUtc : isoUtc + 'Z')
  if (Number.isNaN(parsed.getTime())) return ''
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed)
}

function stopCostLabel(point: SavedPoint): string {
  if (point.donGiaVnd == null) return 'Chưa có giá'
  if (point.donGiaVnd === 0) return 'Miễn phí'
  const qty = point.soLuongTinhGia && point.soLuongTinhGia > 0 ? point.soLuongTinhGia : 1
  return money(point.donGiaVnd * qty)
}

type Props = {
  detail: TripDetail
  onEditPlan: () => void
  onChanged: () => void
}

export function TripActiveView({ detail, onEditPlan, onChanged }: Props) {
  const trip = detail.hanhTrinh
  const todayIso = today()
  const duration = tripDuration(trip.ngayBatDau, trip.ngayKetThuc)
  const ordered = useMemo(() => orderSavedPoints(detail.diem), [detail.diem])
  const progress = useMemo(() => summarizeProgress(ordered), [ordered])
  const defaultDay = useMemo(() => {
    if (progress.nextStopId != null) {
      const next = ordered.find(p => p.diemHanhTrinhId === progress.nextStopId)
      if (next) return Math.max(1, Math.min(duration, dateDistance(trip.ngayBatDau, next.ngayDuKien) + 1))
    }
    return currentTripDay(trip.ngayBatDau, trip.ngayKetThuc, todayIso)
  }, [ordered, progress.nextStopId, trip.ngayBatDau, trip.ngayKetThuc, duration, todayIso])

  const [day, setDay] = useState<number>()
  const [mapTab, setMapTab] = useState(false)
  const [selectedKey, setSelectedKey] = useState<string>()
  const [finishOpen, setFinishOpen] = useState(false)
  const [busyStopId, setBusyStopId] = useState<number>()
  const dayStrip = useRef<HTMLDivElement>(null)
  const action = useAction()

  const journals = useResource<Journal[]>('/so-tay/hanh-trinh/' + trip.hanhTrinhId)
  const journalCount = journals.data?.length ?? 0
  const community = useResource<Community>('/cong-dong')

  const stopsAsDraft = useMemo(
    () => ordered.flatMap(point => savedStop(point, trip.ngayBatDau)),
    [ordered, trip.ngayBatDau],
  )
  const totalBudget = useMemo(() => calcBudget(stopsAsDraft), [stopsAsDraft])
  const days = useMemo(() => Array.from({ length: duration }, (_, i) => i + 1), [duration])
  const activeDay = Math.min(Math.max(1, day ?? defaultDay), duration)
  const activeDate = addDays(trip.ngayBatDau, activeDay - 1)
  const dayPoints = useMemo(
    () => ordered.filter(point => Math.max(1, dateDistance(trip.ngayBatDau, point.ngayDuKien) + 1) === activeDay),
    [ordered, trip.ngayBatDau, activeDay],
  )
  const currentDayIndex = currentTripDay(trip.ngayBatDau, trip.ngayKetThuc, todayIso)
  const isOverdue = todayIso > trip.ngayKetThuc

  const runStopAction = useCallback((pointId: number, state: 'DA_DI' | 'BO_QUA' | 'CHUA_DEN', success: string) => {
    if (action.busy) return
    setBusyStopId(pointId)
    void action.run(async () => {
      await markStop(trip, pointId, state)
      setSelectedKey(undefined)
      onChanged()
    }, success).finally(() => setBusyStopId(undefined))
  }, [action, trip, onChanged])

  const mapPoints = useMemo<TripMapPoint[]>(() => {
    const order = new Map<number, number>()
    return ordered.map(point => {
      const ngay = Math.max(1, dateDistance(trip.ngayBatDau, point.ngayDuKien) + 1)
      const thuTu = (order.get(ngay) ?? 0) + 1
      order.set(ngay, thuTu)
      const kind = pointKind(point)
      const visual = visualStopProgress(point, progress.nextStopId)
      const checkInUrl = kind === 'DI_SAN' && point.diSanId != null && visual !== 'XAC_THUC'
        ? '/check-in' + qs({ diSanId: point.diSanId, hanhTrinhId: trip.hanhTrinhId, diemHanhTrinhId: point.diemHanhTrinhId })
        : undefined
      const manualLabel = visual === 'CHUA_DEN' || visual === 'TIEP_THEO' ? stopManualActionLabel(kind) : undefined
      return {
        key: String(point.diemHanhTrinhId),
        ngay,
        loai: kind,
        ngayDuKien: point.ngayDuKien,
        thuTu,
        ten: point.ten ?? 'Điểm đến',
        diaChi: point.diaChi,
        gioDuKien: point.gioDuKien,
        ghiChu: point.ghiChu,
        viDo: point.viDo,
        kinhDo: point.kinhDo,
        progress: visual,
        anhBiaPath: point.anhBiaPath,
        slug: point.slug,
        checkInUrl,
        manualLabel,
      }
    })
  }, [ordered, trip.ngayBatDau, trip.hanhTrinhId, progress.nextStopId])

  const handleMapMark = useCallback((key: string) => {
    const pointId = Number(key)
    const target = ordered.find(p => p.diemHanhTrinhId === pointId)
    if (!target) return
    const current = effectiveStopProgress(target)
    if (current === 'XAC_THUC' || current === 'DA_DI') return
    runStopAction(pointId, 'DA_DI', `Đã đánh dấu hoàn thành “${target.ten ?? 'điểm đến'}”.`)
  }, [ordered, runStopAction])

  const selectFromMap = useCallback((key: string) => {
    const point = ordered.find(p => String(p.diemHanhTrinhId) === key)
    if (!point) return
    const pointDay = Math.max(1, Math.min(duration, dateDistance(trip.ngayBatDau, point.ngayDuKien) + 1))
    setDay(pointDay)
    setSelectedKey(key)
    if (!window.matchMedia('(max-width: 850px)').matches) {
      requestAnimationFrame(() => document.getElementById('tp-active-stop-' + key)?.scrollIntoView({ block: 'nearest' }))
    }
  }, [ordered, duration, trip.ngayBatDau])

  useEffect(() => {
    const strip = dayStrip.current
    const target = strip?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (target && strip) strip.scrollLeft = target.offsetLeft - (strip.clientWidth - target.offsetWidth) / 2
  }, [activeDay])

  function confirmFinish() {
    void action.run(async () => {
      await changeTripStatus(trip, 'HOAN_THANH')
      setFinishOpen(false)
      onChanged()
    }, 'Đã hoàn thành hành trình.')
  }

  return (
    <div className="tp-page tp-companion">
      <header className="tp-panel tp-active-header">
        <div className="tp-active-top">
          <div className="tp-active-title">
            <Link className="tp-back-btn" to="/hanh-trinh" aria-label="Quay lại danh sách hành trình" title="Hành trình của tôi">
              <ArrowLeft size={17} />
            </Link>
            <div>
              <div className="tp-active-badges">
                <span className="tp-status-pill status-dang_di">Đang đi</span>
                <span className="tp-active-day-badge">Ngày {currentDayIndex}/{duration}</span>
                <span className="tp-active-dates">
                  <CalendarDays size={13} aria-hidden="true" /> {vnDate(trip.ngayBatDau)} – {vnDate(trip.ngayKetThuc)}
                </span>
              </div>
              <h1>{trip.tieuDe}</h1>
              {trip.moTa && <p className="tp-active-note">{trip.moTa}</p>}
            </div>
          </div>

          <div className="tp-active-head-actions">
            <button type="button" className="tp-subtle-btn" onClick={onEditPlan} disabled={action.busy}>
              <PencilLine size={15} /> Chỉnh sửa kế hoạch
            </button>
            <Link className="tp-subtle-btn" to={'/so-tay?hanhTrinhId=' + trip.hanhTrinhId}>
              <BookOpen size={15} /> Sổ tay
            </Link>
            <button type="button" className="tp-primary-btn" onClick={() => setFinishOpen(true)} disabled={action.busy}>
              <Flag size={15} /> Hoàn thành hành trình
            </button>
          </div>
        </div>

        <div className="tp-progress-panel">
          <div className="tp-progress-head">
            <strong>Tiến độ chuyến đi</strong>
            <span>
              <b>{progress.done}/{progress.total}</b> địa điểm đã đi
              {progress.skipped > 0 ? ` · ${progress.skipped} bỏ qua` : ''}
              {' '}({progress.percent}%)
            </span>
          </div>
          <div className="tp-progress-track" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ hành trình">
            <div className="tp-progress-fill" style={{ width: progress.percent + '%' }} />
          </div>
          <div className="tp-active-kpis">
            <span><CheckCircle2 size={14} className="kpi-verified" /> <b>{progress.verified}</b> đã xác thực</span>
            <span><Check size={14} className="kpi-manual" /> <b>{progress.manual}</b> tự đánh dấu</span>
            <span><Camera size={14} /> <b>{detail.checkInIds?.length ?? 0}</b> check-in</span>
            <span><BookOpen size={14} /> <b>{journalCount}</b> nhật ký</span>
            <span><Wallet size={14} /> Dự kiến <b>{formatBudget(totalBudget)}</b>
              {totalBudget.unpricedCount > 0 && totalBudget.pricedCount > 0 && ` · ${totalBudget.unpricedCount} điểm chưa có giá`}
            </span>
          </div>
        </div>

        {progress.nextStopId != null && activeDay !== defaultDay && <div className="tp-stage-actions">
          <button type="button" className="tp-outline-btn" onClick={() => { setDay(undefined); setSelectedKey(undefined); setMapTab(false) }}>
            Điểm tiếp theo · Ngày {defaultDay}: {ordered.find(point => point.diemHanhTrinhId === progress.nextStopId)?.ten}
          </button>
        </div>}
        {isOverdue && (
          <div className="tp-overdue-banner" role="status">
            <span>Chuyến đi đã qua ngày kết thúc dự kiến ({vnDate(trip.ngayKetThuc)}). Bạn có thể tiếp tục cập nhật hoặc bấm hoàn thành để xem tổng kết chuyến đi.</span>
            <button type="button" className="tp-outline-btn" onClick={() => setFinishOpen(true)}>
              Tổng kết hành trình
            </button>
          </div>
        )}

        <LoadState error={action.error} retry={onChanged} />
        <LoadState error={journals.error} retry={journals.reload} />
        <Feedback message={action.message} />
      </header>

      <div className="tp-mobile-switch" role="group" aria-label="Chế độ xem">
        <button type="button" aria-pressed={!mapTab} onClick={() => setMapTab(false)}>
          <ListOrdered size={16} /> Lịch trình
        </button>
        <button type="button" aria-pressed={mapTab} onClick={() => setMapTab(true)}>
          <MapIcon size={16} /> Bản đồ
        </button>
      </div>

      <div className={'tp-workspace ' + (mapTab ? 'show-map' : 'show-list')}>
        <section className="tp-panel tp-planner-card tp-timeline" aria-label="Danh sách điểm dừng đang đi">
          <div className="tp-daybar">
            <div className="tp-days" ref={dayStrip} role="group" aria-label="Chọn ngày trong hành trình">
              {days.map(n => {
                const items = ordered.filter(p => Math.max(1, dateDistance(trip.ngayBatDau, p.ngayDuKien) + 1) === n)
                const doneInDay = items.filter(p => {
                  const st = effectiveStopProgress(p)
                  return st === 'XAC_THUC' || st === 'DA_DI'
                }).length
                return (
                  <button
                    type="button"
                    key={n}
                    aria-pressed={activeDay === n}
                    onClick={() => { setDay(n); setSelectedKey(undefined) }}
                  >
                    <span>Ngày {n} <b>{doneInDay}/{items.length}</b></span>
                    <small>{formatShortDate(addDays(trip.ngayBatDau, n - 1))}</small>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="tp-dayhead">
            <div className="tp-dayhead-copy">
              <h2>Ngày {activeDay} <span>· {vnDate(activeDate)}</span></h2>
              <small>
                {dayPoints.length} điểm trong lịch trình ngày này
              </small>
            </div>
            <button type="button" className="tp-ghost-btn" onClick={onEditPlan}>
              <PencilLine size={14} /> Thêm / sửa điểm
            </button>
          </div>

          <div className="tp-daybody">
            {dayPoints.length === 0 ? (
              <div className="tp-empty-stage">
                <h3>Ngày {activeDay} chưa có điểm dừng nào</h3>
                <p>Bạn có thể chuyển sang ngày khác hoặc bấm chỉnh sửa kế hoạch để bổ sung địa điểm.</p>
                <div className="tp-empty-actions">
                  <button type="button" className="tp-outline-btn" onClick={onEditPlan}>
                    <PencilLine size={15} /> Chỉnh sửa kế hoạch
                  </button>
                </div>
              </div>
            ) : (
              <ol className="tp-active-list">
                {dayPoints.map((point, index) => {
                  const kind = pointKind(point)
                  const Icon = icons[kind]
                  const visual = visualStopProgress(point, progress.nextStopId)
                  const detailHref = stopDetailPath(kind, point.slug)
                  const directionsHref = stopDirectionsUrl(point.viDo, point.kinhDo)
                  const checkInHref = kind === 'DI_SAN' && point.diSanId != null
                    ? '/check-in' + qs({ diSanId: point.diSanId, hanhTrinhId: trip.hanhTrinhId, diemHanhTrinhId: point.diemHanhTrinhId })
                    : null
                  const journalHref = '/so-tay' + qs({
                    hanhTrinhId: trip.hanhTrinhId,
                    diemHanhTrinhId: point.diemHanhTrinhId,
                    checkInId: point.checkInId ?? undefined,
                  })
                  const isBusy = busyStopId === point.diemHanhTrinhId
                  const pointKey = String(point.diemHanhTrinhId)
                  const stateLabel = kind === 'DI_SAN' && visual === 'XAC_THUC'
                    ? 'Đã xác thực GPS'
                    : kind === 'TRAI_NGHIEM' && visual === 'XAC_THUC'
                      ? 'Đối tác đã xác nhận'
                      : STOP_PROGRESS_LABELS[visual]
                  const bookingLabel = point.trangThaiVe
                    ? (BOOKING_STATUS_LABELS[point.trangThaiVe] ?? point.trangThaiVe)
                    : null

                  return (
                    <li
                      key={point.diemHanhTrinhId}
                      id={'tp-active-stop-' + pointKey}
                      className={
                        'tp-active-item state-' + visual.toLowerCase()
                        + (selectedKey === pointKey ? ' is-selected' : '')
                      }
                    >
                      <button
                        type="button"
                        className={'tp-active-marker state-' + visual.toLowerCase()}
                        aria-label={'Xem trên bản đồ: ' + (point.ten ?? 'Điểm đến')}
                        onClick={() => {
                          setSelectedKey(pointKey)
                          if (window.matchMedia('(max-width: 850px)').matches) setMapTab(true)
                        }}
                      >
                        {visual === 'XAC_THUC' || visual === 'DA_DI'
                          ? <Check size={15} />
                          : visual === 'BO_QUA'
                            ? <SkipForward size={13} />
                            : visual === 'TIEP_THEO'
                              ? <Circle size={12} fill="currentColor" />
                              : index + 1}
                      </button>

                      <article className="tp-active-card">
                        <div className="tp-active-card-head">
                          <div className="tp-thumb">
                            <Cover slug={point.slug ?? ''} path={point.anhBiaPath ?? undefined} alt="" />
                          </div>
                          <div className="tp-active-card-meta">
                            <div className="tp-active-card-tags">
                              <span className="tp-stop-kind"><Icon size={12} /> {STOP_KIND_LABELS[kind]}</span>
                              <span className={'tp-progress-chip state-' + visual.toLowerCase()}>{stateLabel}</span>
                            </div>
                            <button type="button" className="tp-name" onClick={() => setSelectedKey(pointKey)}>
                              {point.ten ?? 'Điểm đến'}
                            </button>
                            {point.diaChi && <small className="tp-stop-addr">{point.diaChi}</small>}
                          </div>
                        </div>

                        <div className="tp-active-info-row">
                          <span>
                            <Clock size={13} aria-hidden="true" />
                            {point.gioDuKien ? point.gioDuKien.slice(0, 5) : 'Linh hoạt giờ'}
                          </span>
                          <span className="tp-sep">·</span>
                          <span>{stopCostLabel(point)}</span>
                          {kind === 'TRAI_NGHIEM' && (
                            <>
                              <span className="tp-sep">·</span>
                              <span className={'tp-ticket-chip ' + (point.trangThaiVe ? 'has-ticket' : 'no-ticket')}>
                                <Ticket size={13} aria-hidden="true" />
                                {bookingLabel ?? 'Chưa đăng ký tham gia'}
                              </span>
                            </>
                          )}
                        </div>

                        {point.ghiChu && <p className="tp-active-stop-note">{point.ghiChu}</p>}

                        {visual === 'XAC_THUC' && (
                          <div className="tp-verify-note is-verified">
                            {kind === 'DI_SAN' ? (
                              <>
                                <span>
                                  {point.ghiNhanLucUtc
                                    ? `Check-in lúc ${formatClock(point.ghiNhanLucUtc)}`
                                    : 'Đã xác thực Check-in GPS tại di sản'}
                                </span>
                                <small>Chỉ lần đầu check-in GPS tại mỗi di sản được cộng điểm.</small>
                              </>
                            ) : (
                              <span>Đối tác đã xác nhận tham gia trải nghiệm</span>
                            )}
                          </div>
                        )}

                        {visual === 'DA_DI' && (
                          <div className="tp-verify-note is-manual">
                            <span>
                              Tự đánh dấu đã đi · Không cộng điểm hoặc cấp huy hiệu.
                              {kind === 'DI_SAN' && ' Chưa xác thực GPS.'}
                            </span>
                          </div>
                        )}

                        {visual === 'BO_QUA' && (
                          <div className="tp-verify-note is-skipped">
                            <span>Đã bỏ qua điểm này — không tính vào tiến độ hoàn thành.</span>
                          </div>
                        )}

                        {visual !== 'BO_QUA' && (kind === 'DI_SAN' || kind === 'TRAI_NGHIEM') && (
                          <StopCommunityLink
                            community={community.data}
                            diSanId={point.diSanId}
                            traiNghiemId={point.traiNghiemId}
                            upcoming={visual === 'TIEP_THEO' || visual === 'CHUA_DEN'}
                          />
                        )}

                        <div className="tp-active-actions">
                          {kind === 'TRAI_NGHIEM' && point.yeuCauId != null && (
                            <Link className="tp-stop-act" to="/yeu-cau-tham-gia"><Ticket size={13} /> Vé của tôi</Link>
                          )}
                          {visual === 'XAC_THUC' ? (
                            <>
                              {point.checkInId != null && (
                                <Link className="tp-stop-act" to={'/check-in?checkInId=' + point.checkInId}>
                                  <Camera size={13} /> Xem check-in
                                </Link>
                              )}
                              <Link className="tp-stop-act tp-stop-act-primary" to={journalHref}>
                                <BookOpen size={13} /> Viết nhật ký
                              </Link>
                              {detailHref && (
                                <Link className="tp-stop-act" to={detailHref}>
                                  <ExternalLink size={13} /> Xem chi tiết
                                </Link>
                              )}
                            </>
                          ) : visual === 'DA_DI' ? (
                            <>
                              {checkInHref && (
                                <Link className="tp-stop-act tp-stop-act-primary" to={checkInHref}>
                                  <Camera size={13} /> Check-in GPS
                                </Link>
                              )}
                              <Link className="tp-stop-act" to={journalHref}>
                                <BookOpen size={13} /> Viết nhật ký
                              </Link>
                              <button
                                type="button"
                                className="tp-stop-act"
                                disabled={action.busy || isBusy}
                                onClick={() => runStopAction(point.diemHanhTrinhId, 'CHUA_DEN', 'Đã hoàn tác trạng thái điểm đến.')}
                              >
                                <RotateCcw size={13} /> Hoàn tác
                              </button>
                            </>
                          ) : visual === 'BO_QUA' ? (
                            <>
                              <button
                                type="button"
                                className="tp-stop-act tp-stop-act-primary"
                                disabled={action.busy || isBusy}
                                onClick={() => runStopAction(point.diemHanhTrinhId, 'CHUA_DEN', 'Đã khôi phục điểm đến về lịch trình.')}
                              >
                                <RotateCcw size={13} /> Khôi phục điểm này
                              </button>
                              {detailHref && (
                                <Link className="tp-stop-act" to={detailHref}>
                                  <ExternalLink size={13} /> Xem chi tiết
                                </Link>
                              )}
                            </>
                          ) : (
                            <>
                              {directionsHref && (
                                <a className="tp-stop-act" href={directionsHref} target="_blank" rel="noreferrer">
                                  <Navigation size={13} /> Chỉ đường
                                </a>
                              )}
                              {checkInHref && (
                                <Link className="tp-stop-act tp-stop-act-primary" to={checkInHref}>
                                  <Camera size={13} /> Check-in GPS
                                </Link>
                              )}
                              {kind === 'TRAI_NGHIEM' && detailHref && (
                                <Link className="tp-stop-act tp-stop-act-primary" to={detailHref}>
                                  <Ticket size={13} /> {point.trangThaiVe ? 'Xem trải nghiệm' : 'Xem lịch & Đăng ký'}
                                </Link>
                              )}
                              <button
                                type="button"
                                className={kind === 'LUU_TRU' || kind === 'AN_UONG' ? 'tp-stop-act tp-stop-act-primary' : 'tp-stop-act'}
                                disabled={action.busy || isBusy}
                                onClick={() => runStopAction(point.diemHanhTrinhId, 'DA_DI', `Đã ghi nhận: ${point.ten ?? 'điểm đến'}.`)}
                              >
                                <Check size={13} /> {stopManualActionLabel(kind)}
                              </button>
                              <button
                                type="button"
                                className="tp-stop-act tp-stop-act-muted"
                                disabled={action.busy || isBusy}
                                onClick={() => runStopAction(point.diemHanhTrinhId, 'BO_QUA', `Đã bỏ qua “${point.ten ?? 'điểm đến'}”.`)}
                              >
                                <SkipForward size={13} /> Bỏ qua
                              </button>
                              <Link className="tp-stop-act" to={journalHref}><BookOpen size={13} /> Viết nhật ký</Link>
                              {kind !== 'TRAI_NGHIEM' && detailHref && (
                                <Link className="tp-stop-act" to={detailHref}>
                                  <ExternalLink size={13} /> Chi tiết
                                </Link>
                              )}
                            </>
                          )}
                        </div>
                      </article>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        </section>

        <aside className="tp-panel tp-map-card">
          <div className="tp-map-head">
            <h2><MapPinned size={18} /> Bản đồ tiến độ</h2>
            <small>{mapPoints.filter(p => p.viDo != null && p.kinhDo != null).length} điểm có tọa độ</small>
          </div>
          <Suspense fallback={<LoadState loading />}>
            <TripMap
              mode="active"
              points={mapPoints}
              syncedDay={activeDate}
              syncedDayLabel={'Ngày ' + activeDay}
              highlightedKey={selectedKey}
              onSelectPoint={selectFromMap}
              onMark={handleMapMark}
            />
          </Suspense>
        </aside>
      </div>

      <TripConfirmDialog
        open={finishOpen}
        title="Bạn muốn kết thúc chuyến đi?"
        confirmLabel="Hoàn thành hành trình"
        cancelLabel="Tiếp tục hành trình"
        busy={action.busy}
        onCancel={() => setFinishOpen(false)}
        onConfirm={confirmFinish}
      >
        <Feedback error={action.error} />
        <p>
          Bạn đã ghé thăm <strong>{progress.done}/{progress.total} địa điểm</strong> trong hành trình{' '}
          <strong>{trip.tieuDe}</strong>.
        </p>
        <ul className="tp-confirm-stats">
          <li><strong>{progress.verified}</strong> địa điểm đã xác thực</li>
          <li><strong>{progress.manual}</strong> địa điểm tự đánh dấu</li>
          <li><strong>{progress.skipped}</strong> địa điểm bỏ qua</li>
          <li><strong>{progress.remaining}</strong> địa điểm chưa đến</li>
        </ul>
        {progress.remaining > 0 && (
          <p className="tp-confirm-hint">
            Những địa điểm chưa đến sẽ không được tính vào số điểm đã đi. Bạn vẫn có thể xem lại toàn bộ kỷ niệm sau khi hoàn thành.
          </p>
        )}
      </TripConfirmDialog>
    </div>
  )
}
