import { lazy, Suspense, useMemo } from 'react'
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  MapPin,
  MapPinned,
  RotateCcw,
  SkipForward,
  Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import { today, vnDate } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { Cover, Feedback, LoadState, ProtectedPhoto } from '../../shared/ui'
import { TripCommunityLinks } from '../missions/CommunityLinks'
import { addDays } from './proposal'
import { changeTripStatus } from './tripActions'
import type { TripMapPoint } from './TripMap'
import { useDetails } from './useDetails'
import {
  buildDuplicateDraft,
  calcBudget,
  dateDistance,
  effectiveStopProgress,
  formatBudget,
  orderSavedPoints,
  pointKind,
  savedStop,
  STOP_KIND_LABELS,
  STOP_PROGRESS_LABELS,
  stopDetailPath,
  summarizeProgress,
  tripDuration,
  type Journal,
  type SavedPoint,
  type TripCheckIn,
  type TripDetail,
} from './tripModel'

const TripMap = lazy(() => import('./TripMap'))

type JournalDetail = {
  journal: Journal
  media?: { mediaId?: number; anhPath?: string | null; videoPath?: string | null; chuThich?: string | null }[]
}

function isRealPrivatePhoto(path?: string | null): path is string {
  return !!path && !path.startsWith('demo/') && !path.startsWith('/images/')
}

function isPublicPhoto(path?: string | null): path is string {
  return !!path && path.startsWith('/images/')
}

type Props = {
  detail: TripDetail
  onDuplicated: (newId: number) => void
  onChanged: () => void
}

export function TripSummaryView({ detail, onDuplicated, onChanged }: Props) {
  const trip = detail.hanhTrinh
  const isCanceled = trip.trangThai === 'DA_HUY'
  const duration = tripDuration(trip.ngayBatDau, trip.ngayKetThuc)
  const ordered = useMemo(() => orderSavedPoints(detail.diem), [detail.diem])
  const progress = useMemo(() => summarizeProgress(ordered), [ordered])
  const action = useAction()

  const stopsAsDraft = useMemo(
    () => ordered.flatMap(point => savedStop(point, trip.ngayBatDau)),
    [ordered, trip.ngayBatDau],
  )
  const totalBudget = useMemo(() => calcBudget(stopsAsDraft), [stopsAsDraft])

  const checkInIds = detail.checkInIds ?? []
  const checkInDetails = useDetails<TripCheckIn>(checkInIds.map(id => '/check-in/' + id))
  const journalList = useResource<Journal[]>('/so-tay/hanh-trinh/' + trip.hanhTrinhId)
  const journalDetails = useDetails<JournalDetail>(
    (journalList.data ?? []).map(item => '/so-tay/' + item.nhatKyId),
  )

  const checkIns = useMemo(() => checkInDetails.rows ?? [], [checkInDetails.rows])
  const journals = useMemo(() => {
    const notes = new Map(journalDetails.rows?.map(({ journal }) => [journal.nhatKyId, journal.noiDung]))
    return (journalList.data ?? []).map(item => ({ ...item, noiDung: notes.get(item.nhatKyId) }))
  }, [journalList.data, journalDetails.rows])

  const albumPhotos = useMemo(() => {
    const seen = new Set<string>()
    const items: { path: string; caption: string; kind: 'checkin' | 'journal' }[] = []
    for (const ci of checkIns) {
      if (isRealPrivatePhoto(ci.anhPath) && !seen.has(ci.anhPath)) {
        seen.add(ci.anhPath)
        items.push({ path: ci.anhPath, caption: ci.tenDiSan, kind: 'checkin' })
      }
    }
    for (const row of journalDetails.rows ?? []) {
      const cover = row.journal.anhBiaPath
      if (isRealPrivatePhoto(cover) && !seen.has(cover)) {
        seen.add(cover)
        items.push({ path: cover, caption: row.journal.tieuDe, kind: 'journal' })
      }
      for (const media of row.media ?? []) {
        if (isRealPrivatePhoto(media.anhPath) && !seen.has(media.anhPath)) {
          seen.add(media.anhPath)
          items.push({ path: media.anhPath, caption: media.chuThich || row.journal.tieuDe, kind: 'journal' })
        }
      }
    }
    return items
  }, [checkIns, journalDetails.rows])

  const recordedPoints = useMemo<TripMapPoint[]>(() => {
    const scoped = isCanceled
      ? ordered
      : ordered.filter(point => {
        const st = effectiveStopProgress(point)
        return st === 'XAC_THUC' || st === 'DA_DI'
      })
    const order = new Map<number, number>()
    return scoped.map(point => {
      const ngay = Math.max(1, dateDistance(trip.ngayBatDau, point.ngayDuKien) + 1)
      const thuTu = (order.get(ngay) ?? 0) + 1
      order.set(ngay, thuTu)
      const kind = pointKind(point)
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
        progress: effectiveStopProgress(point),
        anhBiaPath: point.anhBiaPath,
        slug: point.slug,
      }
    })
  }, [ordered, isCanceled, trip.ngayBatDau])

  const byDay = useMemo(() => {
    const groups = new Map<number, SavedPoint[]>()
    for (let d = 1; d <= duration; d++) groups.set(d, [])
    for (const point of ordered) {
      const d = Math.max(1, Math.min(duration, dateDistance(trip.ngayBatDau, point.ngayDuKien) + 1))
      groups.get(d)?.push(point)
    }
    return [...groups.entries()].filter(([, list]) => list.length > 0)
  }, [ordered, duration, trip.ngayBatDau])

  const firstStop = ordered[0]
  const privateCover = isRealPrivatePhoto(trip.anhBiaPath) ? trip.anhBiaPath : undefined
  const publicCover = isPublicPhoto(trip.anhBiaPath)
    ? trip.anhBiaPath
    : firstStop?.anhBiaPath && !firstStop.anhBiaPath.startsWith('demo/')
      ? firstStop.anhBiaPath
      : undefined

  function duplicatePlan() {
    if (action.busy) return
    void action.run(async () => {
      const draft = buildDuplicateDraft(detail, today())
      const created = await api<{ hanhTrinhId: number }>('/hanh-trinh', 'POST', draft)
      onDuplicated(created.hanhTrinhId)
    }, 'Đã tạo bản kế hoạch mới từ hành trình này.')
  }

  function restorePlan() {
    if (action.busy) return
    void action.run(async () => {
      await changeTripStatus(trip, 'LEN_KE_HOACH')
      onChanged()
    }, 'Đã khôi phục hành trình về trạng thái Đang lên kế hoạch.')
  }

  return (
    <div className="tp-page tp-summary-page">
      <section className={'tp-summary-hero ' + (isCanceled ? 'is-canceled' : 'is-completed')}>
        <div className="tp-summary-hero-media">
          {privateCover
            ? <ProtectedPhoto path={privateCover} alt="" />
            : <Cover slug={firstStop?.slug ?? ''} path={publicCover} alt="" />}
          <div className="tp-summary-hero-scrim" />
        </div>

        <div className="tp-summary-hero-inner">
          <div className="tp-summary-nav">
            <Link className="tp-back-btn tp-back-glass" to="/hanh-trinh" aria-label="Quay lại danh sách hành trình">
              <ArrowLeft size={17} />
            </Link>
            <span className={'tp-status-pill ' + (isCanceled ? 'status-da_huy' : 'status-hoan_thanh')}>
              {isCanceled ? 'Hành trình đã hủy' : 'Hành trình đã hoàn thành'}
            </span>
          </div>

          <div className="tp-summary-hero-copy">
            <h1>{trip.tieuDe}</h1>
            <p className="tp-summary-dates">
              <CalendarDays size={15} aria-hidden="true" />
              {vnDate(trip.ngayBatDau)} – {vnDate(trip.ngayKetThuc)} · {duration} ngày
            </p>
            {trip.moTa && <p className="tp-summary-desc">{trip.moTa}</p>}
          </div>

          <div className="tp-summary-actions">
            {isCanceled ? (
              <>
                <button type="button" className="tp-primary-btn" onClick={restorePlan} disabled={action.busy}>
                  <RotateCcw size={16} /> Khôi phục kế hoạch
                </button>
                <button type="button" className="tp-outline-btn tp-outline-light" onClick={duplicatePlan} disabled={action.busy}>
                  <Copy size={15} /> Lên kế hoạch mới từ bản này
                </button>
              </>
            ) : (
              <>
                <Link className="tp-primary-btn" to={'/so-tay?hanhTrinhId=' + trip.hanhTrinhId}>
                  <BookOpen size={16} /> Xem sổ tay hành trình
                </Link>
                <button type="button" className="tp-outline-btn tp-outline-light" onClick={duplicatePlan} disabled={action.busy}>
                  <Copy size={15} /> Lên kế hoạch lại
                </button>
                <a className="tp-ghost-link tp-ghost-light" href="#lich-chi-tiet">Xem lịch chi tiết</a>
              </>
            )}
          </div>
        </div>
      </section>

      <Feedback error={action.error} message={action.message} />

      <section className="tp-summary-kpis" aria-label="Số liệu tổng kết chuyến đi">
        <div className="tp-summary-kpi">
          <small>THỜI LƯỢNG</small>
          <strong>{duration} ngày</strong>
          <span>{vnDate(trip.ngayBatDau)} – {vnDate(trip.ngayKetThuc)}</span>
        </div>
        <div className="tp-summary-kpi">
          <small>{isCanceled ? 'ĐIỂM TRONG KẾ HOẠCH' : 'ĐIỂM ĐÃ ĐẾN'}</small>
          <strong>{isCanceled ? progress.total : `${progress.done}/${progress.total}`}</strong>
          <span>
            {isCanceled
              ? 'Kế hoạch cũ vẫn được lưu lại'
              : `${progress.verified} xác thực · ${progress.manual} tự đánh dấu${progress.skipped ? ` · ${progress.skipped} bỏ qua` : ''}`}
          </span>
        </div>
        <div className="tp-summary-kpi">
          <small>CHECK-IN &amp; NHẬT KÝ</small>
          <strong>{checkInIds.length} · {journals.length}</strong>
          <span>{checkInIds.length} check-in GPS · {journals.length} bài nhật ký</span>
        </div>
        <div className="tp-summary-kpi">
          <small>CHI PHÍ DỰ KIẾN</small>
          <strong>{formatBudget(totalBudget)}</strong>
          <span>
            <Wallet size={12} aria-hidden="true" /> Ước tính theo kế hoạch, không phải chi tiêu thực tế
          </span>
        </div>
      </section>

      <TripCommunityLinks tripId={trip.hanhTrinhId} />

      <div className="tp-summary-grid">
        <section className="tp-panel tp-summary-section" aria-label="Bản đồ dấu chân">
          <div className="tp-section-head">
            <h2><MapPinned size={18} /> {isCanceled ? 'Bản đồ kế hoạch cũ' : 'Bản đồ dấu chân đã ghi nhận'}</h2>
            <small>
              {isCanceled
                ? `${recordedPoints.length} điểm trong kế hoạch`
                : `${recordedPoints.length} điểm đã xác thực hoặc tự đánh dấu`}
            </small>
          </div>
          {recordedPoints.length > 0 ? (
            <Suspense fallback={<LoadState loading />}>
              <TripMap mode="summary" points={recordedPoints} checkIns={checkIns} compact />
            </Suspense>
          ) : (
            <p className="tp-summary-empty">
              Chuyến đi chưa có điểm nào được đánh dấu đã đi hoặc check-in GPS để hiển thị trên bản đồ dấu chân.
            </p>
          )}
        </section>

        <section className="tp-panel tp-summary-section" aria-label="Khoảnh khắc đáng nhớ">
          <div className="tp-section-head">
            <h2><ImageIcon size={18} /> Khoảnh khắc đáng nhớ</h2>
            <small>{albumPhotos.length} hình ảnh thực tế</small>
          </div>
          <LoadState {...journalList} retry={journalList.reload} />
          <LoadState {...checkInDetails} retry={checkInDetails.reload} />
          <LoadState {...journalDetails} retry={journalDetails.reload} />
          {albumPhotos.length > 0 ? (
            <div className="tp-album-grid">
              {albumPhotos.map(item => (
                <figure className="tp-album-tile" key={item.path}>
                  <ProtectedPhoto path={item.path} alt={item.caption} />
                  <figcaption>{item.caption}</figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <div className="tp-summary-empty">
              <p>Chưa có ảnh check-in hoặc ảnh nhật ký nào gắn với hành trình này.</p>
              <Link className="tp-outline-btn" to={'/so-tay?hanhTrinhId=' + trip.hanhTrinhId}>
                <BookOpen size={15} /> Thêm nhật ký &amp; hình ảnh
              </Link>
            </div>
          )}
        </section>
      </div>

      <section className="tp-panel tp-summary-section" id="lich-chi-tiet" aria-label="Lộ trình và kỷ niệm theo ngày">
        <div className="tp-section-head">
          <h2><MapPin size={18} /> Hành trình theo từng ngày</h2>
          <small>{ordered.length} điểm dừng · {journals.length} bài nhật ký</small>
        </div>

        {byDay.length === 0 ? (
          <p className="tp-summary-empty">Hành trình chưa có điểm dừng nào.</p>
        ) : (
          <div className="tp-summary-days">
            {byDay.map(([dayNumber, list]) => {
              const dateIso = addDays(trip.ngayBatDau, dayNumber - 1)
              return (
                <div className="tp-summary-day" key={dayNumber}>
                  <h3>Ngày {dayNumber} <span>· {vnDate(dateIso)}</span></h3>
                  <ol className="tp-summary-stop-list">
                    {list.map(point => {
                      const kind = pointKind(point)
                      const state = effectiveStopProgress(point)
                      const detailHref = stopDetailPath(kind, point.slug)
                      const relatedJournals = journals.filter(
                        j => j.diemHanhTrinhId === point.diemHanhTrinhId
                          || (point.checkInId != null && j.checkInId === point.checkInId),
                      )
                      return (
                        <li key={point.diemHanhTrinhId} className={'tp-summary-stop state-' + state.toLowerCase()}>
                          <span className="tp-summary-dot" aria-hidden="true">
                            {state === 'XAC_THUC'
                              ? <CheckCircle2 size={15} />
                              : state === 'DA_DI'
                                ? <Check size={14} />
                                : state === 'BO_QUA'
                                  ? <SkipForward size={13} />
                                  : <MapPin size={13} />}
                          </span>
                          <div className="tp-summary-stop-body">
                            <div className="tp-summary-stop-top">
                              <div>
                                {detailHref
                                  ? <Link className="tp-summary-stop-name" to={detailHref}>{point.ten ?? 'Điểm đến'}</Link>
                                  : <strong className="tp-summary-stop-name">{point.ten ?? 'Điểm đến'}</strong>}
                                <small className="tp-summary-stop-sub">
                                  {STOP_KIND_LABELS[kind]}
                                  {point.gioDuKien ? ` · ${point.gioDuKien.slice(0, 5)}` : ''}
                                  {point.diaChi ? ` · ${point.diaChi}` : ''}
                                </small>
                              </div>
                              <span className={'tp-progress-chip state-' + state.toLowerCase()}>
                                {STOP_PROGRESS_LABELS[state]}
                              </span>
                            </div>

                            {point.ghiChu && <p className="tp-summary-stop-note">{point.ghiChu}</p>}

                            {relatedJournals.length > 0 && (
                              <div className="tp-summary-notes">
                                {relatedJournals.map(note => (
                                  <article className="tp-summary-note-card" key={note.nhatKyId}>
                                    <div className="tp-summary-note-head">
                                      <strong>{note.tieuDe}</strong>
                                      <small>{vnDate(note.ngayGhi)}</small>
                                    </div>
                                    {note.noiDung && <p>{note.noiDung}</p>}
                                  </article>
                                ))}
                              </div>
                            )}

                            <div className="tp-summary-stop-links">
                              {point.checkInId != null && (
                                <Link className="tp-stop-act" to={'/check-in?checkInId=' + point.checkInId}>
                                  <Camera size={13} /> Xem check-in
                                </Link>
                              )}
                              {!isCanceled && (
                                <Link
                                  className="tp-stop-act"
                                  to={`/so-tay?hanhTrinhId=${trip.hanhTrinhId}&diemHanhTrinhId=${point.diemHanhTrinhId}${point.checkInId ? '&checkInId=' + point.checkInId : ''}`}
                                >
                                  <BookOpen size={13} /> Viết thêm kỷ niệm
                                </Link>
                              )}
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
