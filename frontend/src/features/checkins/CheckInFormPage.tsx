import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Compass,
  HelpCircle,
  Images,
  LayoutGrid,
  List,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  Stamp,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, errorText, qs, upload } from '../../shared/api'
import { vnDate } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { Pager } from '../../shared/Pager'
import type { Heritage, Page } from '../../shared/types'
import { Cover, Empty, Feedback, LoadState, ProtectedPhoto } from '../../shared/ui'
import { CheckInConfirmMap } from './CheckInConfirmMap'
import { CheckInFootprintsMap } from './CheckInFootprintsMap'
import { CheckInWelcome } from './CheckInWelcome'
import type {
  CheckInEligibility,
  CheckInFootprints,
  CheckInItem,
  CheckInNearbyPlace,
  CheckInReceipt,
  CheckInSummary,
  CheckInTab,
} from './checkin-types'
import {
  formatDistance,
  formatFileSize,
  formatVnTime,
  hasPrivatePhoto,
  hasValidCoords,
  haversineMeters,
} from './checkin-types'
import { position } from './position'
import { SavedCheckIn } from './SavedCheckIn'
import { useTripCheckIn } from './TripCheckIn'
import { journalUrl, positiveId } from './trip-context'
import { StampRewards } from './StampRewards'
import './checkins.css'

const WELCOME_KEY = 'dcds.checkin.welcome.v1'
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_IMAGE_BYTES = 32 * 1024 * 1024

type SelectedPlace = {
  diSanId: number
  slug?: string
  ten: string
  tinhThanh?: string
  loaiDiSan?: string
  diaChi?: string
  viDo?: number
  kinhDo?: number
  banKinhCheckInM?: number
  saiSoGpsToiDaM?: number
  anhBiaPath?: string | null
}

type CompletedStamp = {
  receipt: CheckInReceipt
  diSanId: number
  tenDiSan: string
  slugDiSan?: string
  tinhThanh?: string
  ghiChu?: string
  anhPath?: string
}

function readWelcomeSeen(): boolean {
  try {
    return window.sessionStorage.getItem(WELCOME_KEY) === '1'
  } catch {
    return false
  }
}

function markWelcomeSeen() {
  try {
    window.sessionStorage.setItem(WELCOME_KEY, '1')
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
}

function toSelectedPlace(item: Heritage | CheckInNearbyPlace): SelectedPlace {
  return {
    diSanId: item.diSanId,
    slug: item.slug,
    ten: item.ten,
    tinhThanh: item.tinhThanh,
    loaiDiSan: item.loaiDiSan,
    diaChi: item.diaChi,
    viDo: item.viDo,
    kinhDo: item.kinhDo,
    banKinhCheckInM: item.banKinhCheckInM,
    saiSoGpsToiDaM: item.saiSoGpsToiDaM,
    anhBiaPath: item.anhBiaPath,
  }
}

export function CheckInFormPage() {
  const [params] = useSearchParams()
  if (params.has('checkInId')) return <SavedCheckIn id={positiveId(params.get('checkInId'))} />
  return <CheckInFlow key={params.toString()} params={params} />
}

function CheckInFlow({ params }: { params: URLSearchParams }) {
  const initialHeritageId = params.get('diSanId')?.trim() ?? ''
  const tabBaseId = useId()

  const [welcomeOpen, setWelcomeOpen] = useState(() => !initialHeritageId && !params.has('hanhTrinhId') && !params.has('diemHanhTrinhId') && !readWelcomeSeen())
  const guideBtnRef = useRef<HTMLButtonElement>(null)
  const flowHeadingRef = useRef<HTMLHeadingElement>(null)

  const [tab, setTab] = useState<CheckInTab>('checkin')
  const [step, setStep] = useState<1 | 2 | 3>(() => (initialHeritageId ? 2 : 1))
  const [pickMode, setPickMode] = useState<'nearby' | 'search'>('nearby')

  const [heritage, setHeritage] = useState(initialHeritageId)
  const [pickedCache, setPickedCache] = useState<SelectedPlace>()
  const [searchQuery, setSearchQuery] = useState('')
  const [placePage, setPlacePage] = useState(1)

  const [nearbyPlaces, setNearbyPlaces] = useState<CheckInNearbyPlace[]>()
  const [gps, setGps] = useState<GeolocationCoordinates>()
  const [eligibility, setEligibility] = useState<{ key: string; data?: CheckInEligibility; error?: string }>()

  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<File>()
  const [photoError, setPhotoError] = useState('')
  const [completed, setCompleted] = useState<CompletedStamp>()

  const [historyPage, setHistoryPage] = useState(1)
  const [historySearch, setHistorySearch] = useState('')
  const [photoOnly, setPhotoOnly] = useState(false)
  const [historyView, setHistoryView] = useState<'timeline' | 'album'>('timeline')
  const [mapFocusId, setMapFocusId] = useState<number>()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploaded = useRef<{ file: File; path: string } | undefined>(undefined)
  const attempt = useRef<{ payload: string; id: string } | undefined>(undefined)
  const locked = useRef(false)

  const nearbyAction = useAction()
  const locateAction = useAction()
  const submitAction = useAction()

  const summary = useResource<CheckInSummary>('/check-in/tong-quan')
  const places = useResource<Page<Heritage>>(
    '/di-san' + qs({ q: searchQuery, trang: placePage, kichThuoc: 12 }),
  )
  const selectedResource = useResource<Page<Heritage>>(
    heritage ? '/di-san' + qs({ diSanId: heritage, kichThuoc: 1 }) : null,
  )
  const history = useResource<Page<CheckInItem>>(
    '/check-in' + qs({ trang: historyPage, coAnh: photoOnly ? 'true' : undefined, q: historySearch.trim() || undefined }),
  )
  const footprints = useResource<CheckInFootprints>(tab === 'map' || completed ? '/check-in/dau-chan' : null)

  const checkedTodaySet = useMemo(
    () => new Set(summary.data?.daCheckInHomNayIds ?? []),
    [summary.data?.daCheckInHomNayIds],
  )

  const pick: SelectedPlace | undefined = useMemo(() => {
    if (!heritage) return undefined
    const fromCatalog = places.data?.muc.find(p => String(p.diSanId) === heritage)
    if (fromCatalog) return toSelectedPlace(fromCatalog)
    const fromSelected = selectedResource.data?.muc[0]
    if (fromSelected && String(fromSelected.diSanId) === heritage) return toSelectedPlace(fromSelected)
    if (pickedCache && String(pickedCache.diSanId) === heritage) return pickedCache
    return undefined
  }, [heritage, places.data, selectedResource.data, pickedCache])

  const photoPreviewUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : undefined), [photo])

  useEffect(() => {
    if (!photoPreviewUrl) return
    return () => { URL.revokeObjectURL(photoPreviewUrl) }
  }, [photoPreviewUrl])

  const evalKey = pick && gps
    ? `${pick.diSanId}:${gps.latitude.toFixed(6)}:${gps.longitude.toFixed(6)}:${gps.accuracy.toFixed(2)}`
    : null

  useEffect(() => {
    if (!pick || !gps || !evalKey) return
    const abort = new AbortController()
    const payload = {
      diSanId: pick.diSanId,
      viDo: Number(gps.latitude.toFixed(6)),
      kinhDo: Number(gps.longitude.toFixed(6)),
      saiSoGpsM: Number(Math.min(1000000, Math.max(0.01, gps.accuracy)).toFixed(2)),
    }
    api<CheckInEligibility>('/check-in/kiem-tra', 'POST', payload, abort.signal)
      .then(data => {
        if (!abort.signal.aborted) setEligibility({ key: evalKey, data })
      })
      .catch(err => {
        if (!abort.signal.aborted) setEligibility({ key: evalKey, error: errorText(err) })
      })
    return () => abort.abort()
  }, [evalKey, pick, gps])

  const liveEligibility = evalKey && eligibility?.key === evalKey ? eligibility.data : undefined
  const evalError = evalKey && eligibility?.key === evalKey ? eligibility.error : undefined
  const evaluating = !!evalKey && eligibility?.key !== evalKey

  const fallbackDistance = useMemo(() => {
    if (!pick || !gps || !hasValidCoords(pick.viDo, pick.kinhDo)) return undefined
    return haversineMeters(gps.latitude, gps.longitude, pick.viDo!, pick.kinhDo!)
  }, [pick, gps])

  const effectiveDistance = liveEligibility?.khoangCachM ?? fallbackDistance
  const effectiveRadius = liveEligibility?.banKinhCheckInM ?? pick?.banKinhCheckInM
  const effectiveMaxGps = liveEligibility?.saiSoGpsToiDaM ?? pick?.saiSoGpsToiDaM
  const alreadyCheckedToday = liveEligibility?.daCheckInHomNay ?? (pick ? checkedTodaySet.has(pick.diSanId) : false)
  const gpsTooInaccurate = !!gps && (
    liveEligibility ? !liveEligibility.gpsDatChuan
      : effectiveMaxGps != null && gps.accuracy > effectiveMaxGps
  )
  const outOfRadius = !!gps && (
    liveEligibility ? !liveEligibility.trongBanKinh
      : effectiveDistance != null && effectiveRadius != null && effectiveDistance > effectiveRadius
  )
  const notPublic = liveEligibility ? !liveEligibility.congKhai : false
  const trip = useTripCheckIn(params, summary, liveEligibility, completed?.receipt, history.data?.muc)
  const canSubmit = trip.canStart && !!pick && !!gps && !evaluating && !gpsTooInaccurate && !outOfRadius && !alreadyCheckedToday && !notPublic

  function dismissWelcome(startNow: boolean) {
    markWelcomeSeen()
    setWelcomeOpen(false)
    requestAnimationFrame(() => {
      if (startNow) {
        setTab('checkin')
        flowHeadingRef.current?.focus()
      } else {
        guideBtnRef.current?.focus()
      }
    })
  }

  function selectPlace(place: SelectedPlace, keepGps: boolean) {
    setHeritage(String(place.diSanId))
    setPickedCache(place)
    if (!keepGps) setGps(undefined)
    setCompleted(undefined)
    attempt.current = undefined
    setStep(2)
  }

  function handleSelectPhoto(file?: File) {
    setPhotoError('')
    if (!file) {
      setPhoto(undefined)
      uploaded.current = undefined
      return
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setPhotoError('Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setPhotoError('Ảnh vượt quá giới hạn 32 MB. Hãy chọn tệp nhẹ hơn.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setPhoto(file)
    uploaded.current = undefined
  }

  function removeSelectedPhoto() {
    setPhoto(undefined)
    setPhotoError('')
    uploaded.current = undefined
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function startAnotherCheckIn() {
    setCompleted(undefined)
    setHeritage('')
    setPickedCache(undefined)
    setGps(undefined)
    setNote('')
    removeSelectedPhoto()
    attempt.current = undefined
    setStep(1)
  }

  async function scanNearby() {
    await nearbyAction.run(async () => {
      const coords = await position()
      setGps(coords)
      const list = await api<CheckInNearbyPlace[]>('/check-in/gan', 'POST', {
        viDo: Number(coords.latitude.toFixed(6)),
        kinhDo: Number(coords.longitude.toFixed(6)),
        gioiHan: 12,
      })
      setNearbyPlaces(list)
    }, 'Đã quét các di sản quanh vị trí hiện tại.')
  }

  async function refreshGps() {
    await locateAction.run(async () => {
      const coords = await position()
      setGps(coords)
    }, 'Đã cập nhật vị trí GPS.')
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (locked.current || !trip.canStart || (trip.requested && pick?.diSanId !== trip.heritageId)) return
    locked.current = true

    void submitAction.run(async () => {
      if (!pick || !gps) throw new Error('Hãy chọn di sản và lấy vị trí GPS trước khi xác nhận.')
      if (notPublic) throw new Error('Di sản này hiện không mở check-in.')
      if (gpsTooInaccurate) throw new Error('Độ chính xác GPS chưa đạt yêu cầu. Hãy lấy lại vị trí ở nơi thoáng.')
      if (outOfRadius) throw new Error('Vị trí hiện nằm ngoài bán kính check-in của di sản.')
      if (alreadyCheckedToday) throw new Error('Bạn đã check-in di sản này trong ngày hôm nay.')

      if (photo && (!ALLOWED_IMAGE_TYPES.includes(photo.type) || photo.size > MAX_IMAGE_BYTES)) {
        throw new Error('Chọn ảnh JPEG, PNG hoặc WebP tối đa 32 MB.')
      }

      if (photo && uploaded.current?.file !== photo) {
        uploaded.current = { file: photo, path: await upload(photo) }
      }

      const trimmedNote = note.trim()
      const anhPath = photo ? uploaded.current?.path : undefined
      const input = {
        diSanId: pick.diSanId,
        viDo: Number(gps.latitude.toFixed(6)),
        kinhDo: Number(gps.longitude.toFixed(6)),
        saiSoGpsM: Number(Math.max(0.01, gps.accuracy).toFixed(2)),
        ghiChu: trimmedNote || null,
        anhPath: anhPath ?? null,
        videoPath: null,
      }
      const payload = JSON.stringify(input)
      if (attempt.current?.payload !== payload) {
        attempt.current = { id: crypto.randomUUID(), payload }
      }

      const receipt = await api<CheckInReceipt>('/check-in', 'POST', {
        ...input,
        maYeuCau: attempt.current.id,
      }).catch(error => {
        // A duplicate response or a lost receipt can still mean today's stamp exists.
        if (trip.requested) summary.reload()
        throw error
      })

      setCompleted({
        receipt,
        diSanId: pick.diSanId,
        tenDiSan: pick.ten,
        slugDiSan: pick.slug,
        tinhThanh: pick.tinhThanh,
        ghiChu: trimmedNote || undefined,
        anhPath,
      })
      setNote('')
      removeSelectedPhoto()
      attempt.current = undefined
      setGps(undefined)
      setHistoryPage(1)
      summary.reload()
      history.reload()
      footprints.reload()
      setStep(3)
      if (trip.requested) await trip.link(receipt.checkInId)
    }, 'Đã đóng dấu check-in thành công.').finally(() => {
      locked.current = false
    })
  }

  const tabs: { id: CheckInTab; label: string; icon: typeof Stamp; badge?: number }[] = [
    { id: 'checkin', label: 'Ghi dấu mới', icon: Stamp },
    { id: 'history', label: 'Lịch sử & Album', icon: Images, badge: summary.data?.tongCheckIn },
    { id: 'map', label: 'Bản đồ dấu chân', icon: MapIcon, badge: summary.data?.soDiSanDaDen },
  ]

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? tabs.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    const nextTab = tabs[nextIndex]
    setTab(nextTab.id)
    document.getElementById(`${tabBaseId}-tab-${nextTab.id}`)?.focus()
  }

  return (
    <div className="ci-page">
      {welcomeOpen && <CheckInWelcome onDismiss={dismissWelcome} />}

      <section className="ci-hero" aria-label="Tổng quan hộ chiếu check-in di sản">
        <div className="ci-hero-content">
          <div className="ci-hero-top">
            <p className="ci-eyebrow">HỘ CHIẾU DI SẢN · DẤU CHÂN CỦA TÔI</p>
            <button
              ref={guideBtnRef}
              type="button"
              className="ci-guide-btn"
              onClick={() => setWelcomeOpen(true)}
            >
              <HelpCircle size={16} aria-hidden="true" /> Hướng dẫn check-in
            </button>
          </div>
          <h1>Check-in di sản</h1>
          <p className="ci-hero-lead">
            Xác thực vị trí ngay tại di sản bạn ghé thăm, lưu giữ khoảnh khắc riêng tư trong hộ chiếu và nối dài bản đồ hành trình khắp Việt Nam.
          </p>

          <dl className="ci-stats" aria-label="Thống kê check-in của bạn">
            <div className="ci-stat">
              <dt>Di sản đã đến</dt>
              <dd>
                {summary.data ? (
                  <>
                    <strong>{summary.data.soDiSanDaDen}</strong>
                    <span>/ {summary.data.tongDiSanCongKhai}</span>
                  </>
                ) : (
                  <strong>—</strong>
                )}
              </dd>
            </div>
            <div className="ci-stat">
              <dt>Lượt đóng dấu</dt>
              <dd><strong>{summary.data ? summary.data.tongCheckIn : '—'}</strong></dd>
            </div>
            <div className="ci-stat">
              <dt>Tỉnh thành</dt>
              <dd><strong>{summary.data ? summary.data.soTinhThanhDaDen : '—'}</strong></dd>
            </div>
            <div className="ci-stat">
              <dt>Ảnh kỷ niệm</dt>
              <dd><strong>{summary.data ? summary.data.soCheckInCoAnh : '—'}</strong></dd>
            </div>
          </dl>
        </div>

        <figure className="ci-hero-photo">
          <img
            src="/images/di-san/hoi-an.webp"
            alt="Phố cổ Hội An rực ánh đèn lồng bên bờ sông Hoài về đêm."
          />
          <figcaption className="ci-hero-caption">
            <span>Phố cổ Hội An</span>
            <a
              href="/images/nguon-anh.html"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Nguồn ảnh của lumoplank (mở thẻ mới)"
            >
              Ảnh: lumoplank
            </a>
          </figcaption>
        </figure>
      </section>

      <div className="ci-tabs" role="tablist" aria-label="Chế độ xem check-in di sản">
        {tabs.map(({ id, label, icon: Icon, badge }, index) => {
          const active = tab === id
          return (
            <button
              key={id}
              id={`${tabBaseId}-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${tabBaseId}-panel-${id}`}
              tabIndex={active ? 0 : -1}
              className={`ci-tab ${active ? 'is-active' : ''}`}
              onClick={() => setTab(id)}
              onKeyDown={e => onTabKeyDown(e, index)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
              {badge != null && <span className="ci-tab-count">{badge}</span>}
            </button>
          )
        })}
      </div>

      {tab === 'checkin' && (
        <section
          id={`${tabBaseId}-panel-checkin`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-checkin`}
          className="ci-panel"
        >
          {trip.panel}
          {!trip.requested && <ol className="ci-stepper" aria-label="Các bước check-in">
            <li className={step === 1 ? 'is-current' : 'is-done'}>
              <button
                type="button"
                className="ci-step-btn"
                disabled={step === 1}
                onClick={() => { setCompleted(undefined); setStep(1) }}
              >
                <span className="ci-step-num">1</span>
                <span>Chọn di sản</span>
              </button>
            </li>
            <li className={step === 2 ? 'is-current' : step === 3 ? 'is-done' : ''}>
              <button
                type="button"
                className="ci-step-btn"
                disabled={step !== 3 && !pick}
                onClick={() => { if (pick) { setCompleted(undefined); setStep(2) } }}
              >
                <span className="ci-step-num">2</span>
                <span>Xác nhận GPS &amp; Ảnh</span>
              </button>
            </li>
            <li className={step === 3 ? 'is-current' : ''}>
              <span className="ci-step-btn">
                <span className="ci-step-num">3</span>
                <span>Đóng dấu hộ chiếu</span>
              </span>
            </li>
          </ol>}

          {step === 1 && !trip.requested && (
            <div className="ci-surface ci-step-card">
              <div className="ci-step-header">
                <div>
                  <p className="ci-kicker">Bước 1 · Chọn điểm đến</p>
                  <h2 ref={flowHeadingRef} tabIndex={-1}>Bạn đang đứng tại di sản nào?</h2>
                </div>
                <div className="ci-mode-switch" role="group" aria-label="Cách chọn di sản">
                  <button
                    type="button"
                    className={`ci-mode-btn ${pickMode === 'nearby' ? 'is-active' : ''}`}
                    aria-pressed={pickMode === 'nearby'}
                    onClick={() => setPickMode('nearby')}
                  >
                    <Navigation size={15} aria-hidden="true" /> Gần tôi bằng GPS
                  </button>
                  <button
                    type="button"
                    className={`ci-mode-btn ${pickMode === 'search' ? 'is-active' : ''}`}
                    aria-pressed={pickMode === 'search'}
                    onClick={() => setPickMode('search')}
                  >
                    <Search size={15} aria-hidden="true" /> Tìm trong danh mục
                  </button>
                </div>
              </div>

              {pickMode === 'nearby' ? (
                <div className="ci-nearby-box">
                  <div className="ci-nearby-banner">
                    <div>
                      <h3>Tìm nhanh di sản quanh vị trí hiện tại</h3>
                      <p>
                        Khoảng cách được tính theo hệ tọa độ WGS84 đồng bộ với hệ thống xác thực check-in.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="button primary"
                      disabled={nearbyAction.busy}
                      onClick={() => void scanNearby()}
                    >
                      <LocateFixed size={17} aria-hidden="true" />
                      {nearbyAction.busy ? 'Đang định vị…' : nearbyPlaces ? 'Quét lại quanh tôi' : 'Tìm di sản gần tôi'}
                    </button>
                  </div>

                  <Feedback error={nearbyAction.error} message={nearbyPlaces ? nearbyAction.message : undefined} />

                  {gps && (
                    <p className="ci-gps-chip">
                      <ShieldCheck size={15} aria-hidden="true" />
                      Sai số GPS thiết bị hiện tại: <strong>{Math.ceil(gps.accuracy)} m</strong>
                    </p>
                  )}

                  {nearbyPlaces && nearbyPlaces.length > 0 && (
                    <div className="ci-place-grid">
                      {nearbyPlaces.map(place => (
                        <article
                          key={place.diSanId}
                          className={`ci-place-card ${place.trongBanKinh ? 'is-in-range' : ''}`}
                        >
                          <div className="ci-place-thumb">
                            <Cover slug={place.slug} path={place.anhBiaPath ?? undefined} alt={place.ten} />
                            <span className={`ci-range-pill ${place.daCheckInHomNay ? 'is-done' : place.trongBanKinh ? 'is-ok' : 'is-far'}`}>
                              {place.daCheckInHomNay
                                ? 'Đã check-in hôm nay'
                                : place.trongBanKinh
                                  ? 'Trong bán kính'
                                  : formatDistance(place.khoangCachM)}
                            </span>
                          </div>
                          <div className="ci-place-body">
                            <small className="ci-place-loc">
                              <MapPin size={13} aria-hidden="true" /> {place.tinhThanh} · {place.loaiDiSan}
                            </small>
                            <h4>{place.ten}</h4>
                            <p className="ci-place-specs">
                              Cách tâm {formatDistance(place.khoangCachM)} · Bán kính {place.banKinhCheckInM} m
                            </p>
                            <button
                              type="button"
                              className={`button ${place.trongBanKinh && !place.daCheckInHomNay ? 'primary' : 'outline'}`}
                              onClick={() => selectPlace(toSelectedPlace(place), true)}
                            >
                              Chọn điểm này <ArrowRight size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}

                  {nearbyPlaces && nearbyPlaces.length === 0 && (
                    <Empty title="Chưa có di sản công khai nào trong danh sách." />
                  )}

                  {!nearbyPlaces && !nearbyAction.busy && (
                    <div className="ci-nearby-hint">
                      <Compass size={26} strokeWidth={1.3} aria-hidden="true" />
                      <p>
                        Bấm <strong>Tìm di sản gần tôi</strong> để xem ngay các điểm có thể check-in gần bạn, hoặc chuyển sang tab{' '}
                        <button type="button" className="ci-inline-link" onClick={() => setPickMode('search')}>
                          Tìm trong danh mục
                        </button>.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="ci-search-box">
                  <div className="ci-search-bar">
                    <label className="ci-search-field">
                      <span>Tìm theo tên di sản</span>
                      <div className="ci-input-icon">
                        <Search size={17} aria-hidden="true" />
                        <input
                          type="search"
                          maxLength={100}
                          value={searchQuery}
                          onChange={e => { setSearchQuery(e.target.value); setPlacePage(1) }}
                          placeholder="Ví dụ: Hội An, Đại Nội Huế, Mỹ Sơn…"
                        />
                      </div>
                    </label>
                    {places.data && (
                      <small className="ci-result-note" role="status">
                        {places.data.tong} di sản đang mở check-in
                      </small>
                    )}
                  </div>

                  <LoadState {...places} retry={places.reload} />

                  {places.data && places.data.muc.length > 0 && (
                    <>
                      <div className="ci-place-grid">
                        {places.data.muc.map(place => {
                          const doneToday = checkedTodaySet.has(place.diSanId)
                          return (
                            <article key={place.diSanId} className="ci-place-card">
                              <div className="ci-place-thumb">
                                <Cover slug={place.slug} path={place.anhBiaPath} alt={place.ten} />
                                {doneToday && <span className="ci-range-pill is-done">Đã check-in hôm nay</span>}
                              </div>
                              <div className="ci-place-body">
                                <small className="ci-place-loc">
                                  <MapPin size={13} aria-hidden="true" /> {place.tinhThanh} · {place.loaiDiSan}
                                </small>
                                <h4>{place.ten}</h4>
                                <p className="ci-place-specs">
                                  Bán kính {place.banKinhCheckInM ?? 150} m · GPS tối đa {place.saiSoGpsToiDaM ?? 50} m
                                </p>
                                <button
                                  type="button"
                                  className="button outline"
                                  onClick={() => selectPlace(toSelectedPlace(place), false)}
                                >
                                  Chọn điểm này <ArrowRight size={15} aria-hidden="true" />
                                </button>
                              </div>
                            </article>
                          )
                        })}
                      </div>
                      <Pager
                        page={placePage}
                        size={places.data.kichThuoc}
                        total={places.data.tong}
                        change={setPlacePage}
                        label="Trang danh mục di sản check-in"
                      />
                    </>
                  )}

                  {places.data?.tong === 0 && (
                    <Empty title="Không tìm thấy di sản khớp từ khóa.">
                      <button type="button" className="button quiet" onClick={() => { setSearchQuery(''); setPlacePage(1) }}>
                        Xem toàn bộ danh mục
                      </button>
                    </Empty>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 2 && trip.canStart && (
            <div className="ci-confirm-layout">
              {!pick ? (
                <div className="ci-surface ci-step-card">
                  <LoadState {...selectedResource} retry={selectedResource.reload} />
                  {selectedResource.data?.tong === 0 && (
                    <Empty title="Di sản đã chọn hiện không còn mở check-in.">
                      {!trip.requested && <button type="button" className="button primary" onClick={() => { setHeritage(''); setStep(1) }}>
                        <ArrowLeft size={16} aria-hidden="true" /> Chọn di sản khác
                      </button>}
                    </Empty>
                  )}
                </div>
              ) : (
                <>
                  <div className="ci-surface ci-step-card">
                    <div className="ci-step-header">
                      <div>
                        <p className="ci-kicker">Bước 2 · Xác thực &amp; Lưu kỷ niệm</p>
                        <h2 ref={flowHeadingRef} tabIndex={-1}>Xác nhận check-in tại di sản</h2>
                      </div>
                      {!trip.requested && <button
                        type="button"
                        className="button quiet"
                        disabled={submitAction.busy}
                        onClick={() => setStep(1)}
                      >
                        <ArrowLeft size={16} aria-hidden="true" /> Đổi di sản
                      </button>}
                    </div>

                    <div className="ci-picked-banner">
                      <div className="ci-picked-cover">
                        <Cover slug={pick.slug ?? ''} path={pick.anhBiaPath ?? undefined} alt={pick.ten} />
                      </div>
                      <div className="ci-picked-info">
                        <small>{[pick.tinhThanh, pick.loaiDiSan].filter(Boolean).join(' · ')}</small>
                        <h3>{pick.ten}</h3>
                        {pick.diaChi && <p>{pick.diaChi}</p>}
                        <div className="ci-picked-rules">
                          <span>Bán kính check-in: <strong>{effectiveRadius ?? '—'} m</strong></span>
                          <span>Sai số GPS tối đa: <strong>{effectiveMaxGps ?? '—'} m</strong></span>
                        </div>
                      </div>
                    </div>

                    <div className="ci-gps-panel">
                      <div className="ci-gps-head">
                        <div>
                          <h3>1. Xác thực vị trí GPS</h3>
                          <p>Bấm lấy vị trí ngay khi bạn đứng trong khuôn viên di sản.</p>
                        </div>
                        <button
                          type="button"
                          className="button outline"
                          disabled={locateAction.busy || submitAction.busy}
                          onClick={() => void refreshGps()}
                        >
                          <LocateFixed size={17} aria-hidden="true" />
                          {locateAction.busy ? 'Đang lấy GPS…' : gps ? 'Lấy lại vị trí' : 'Lấy vị trí hiện tại'}
                        </button>
                      </div>

                      <Feedback error={locateAction.error} message={gps ? locateAction.message : undefined} />
                      {evalError && <Feedback error={evalError} />}

                      {gps ? (
                        <div className="ci-checks-grid" aria-live="polite">
                          <div className={`ci-check-pill ${gpsTooInaccurate ? 'is-fail' : 'is-pass'}`}>
                            {gpsTooInaccurate
                              ? <TriangleAlert size={17} aria-hidden="true" />
                              : <CheckCircle2 size={17} aria-hidden="true" />}
                            <div>
                              <strong>Sai số GPS: {Math.ceil(gps.accuracy)} m</strong>
                              <small>
                                {effectiveMaxGps != null
                                  ? `Cho phép tối đa ${effectiveMaxGps} m`
                                  : 'Đang đối chiếu tiêu chuẩn GPS'}
                              </small>
                            </div>
                          </div>

                          <div className={`ci-check-pill ${outOfRadius ? 'is-fail' : 'is-pass'}`}>
                            {outOfRadius
                              ? <TriangleAlert size={17} aria-hidden="true" />
                              : <CheckCircle2 size={17} aria-hidden="true" />}
                            <div>
                              <strong>
                                {evaluating ? 'Đang tính khoảng cách…' : `Cách tâm: ${formatDistance(effectiveDistance)}`}
                              </strong>
                              <small>
                                {effectiveRadius != null
                                  ? `Bán kính hợp lệ: ${effectiveRadius} m`
                                  : 'Đang kiểm tra bán kính'}
                              </small>
                            </div>
                          </div>

                          <div className={`ci-check-pill ${alreadyCheckedToday ? 'is-fail' : 'is-pass'}`}>
                            {alreadyCheckedToday
                              ? <TriangleAlert size={17} aria-hidden="true" />
                              : <CheckCircle2 size={17} aria-hidden="true" />}
                            <div>
                              <strong>{alreadyCheckedToday ? 'Đã check-in hôm nay' : 'Sẵn sàng đóng dấu'}</strong>
                              <small>Mỗi di sản ghi nhận 1 lượt/ngày (giờ Việt Nam)</small>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="ci-gps-empty">
                          Chưa có tọa độ thiết bị. Hãy bấm <strong>Lấy vị trí hiện tại</strong> để kiểm tra khoảng cách và độ chính xác GPS.
                        </p>
                      )}

                      {liveEligibility?.lyDo && (
                        <Feedback error={`${liveEligibility.lyDo} Ghi chú và ảnh bạn chọn vẫn được giữ nguyên.`} />
                      )}
                      {!liveEligibility && gpsTooInaccurate && (
                        <Feedback error="GPS chưa đủ chính xác. Thử lấy lại vị trí ở nơi thông thoáng; ghi chú và ảnh vẫn được giữ." />
                      )}
                      {!liveEligibility && !gpsTooInaccurate && outOfRadius && (
                        <Feedback error="Vị trí hiện nằm ngoài bán kính check-in. Di chuyển lại gần di sản rồi lấy lại GPS." />
                      )}
                      {!liveEligibility && alreadyCheckedToday && (
                        <Feedback error="Bạn đã check-in di sản này trong ngày hôm nay." />
                      )}
                    </div>

                    <form className="ci-confirm-form" onSubmit={handleSubmit}>
                      <div className="ci-field-group">
                        <div className="ci-field-head">
                          <label htmlFor="ci-photo-input">
                            <Camera size={16} aria-hidden="true" /> 2. Ảnh kỷ niệm (tùy chọn)
                          </label>
                          <small>JPEG, PNG hoặc WebP · tối đa 32 MB · lưu riêng tư</small>
                        </div>

                        <div className="ci-photo-picker">
                          <input
                            id="ci-photo-input"
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={submitAction.busy}
                            onChange={e => handleSelectPhoto(e.target.files?.[0])}
                            className="ci-file-input"
                          />
                          {!photo ? (
                            <label htmlFor="ci-photo-input" className="ci-dropzone">
                              <Upload size={20} aria-hidden="true" />
                              <span>Chọn ảnh từ thiết bị của bạn</span>
                              <small>Không bắt buộc chụp trực tiếp — bạn có thể chọn ảnh có sẵn hoặc bỏ qua</small>
                            </label>
                          ) : (
                            <div className="ci-photo-preview-card">
                              {photoPreviewUrl && (
                                <img
                                  className="ci-photo-preview-img"
                                  src={photoPreviewUrl}
                                  alt="Xem trước ảnh kỷ niệm check-in"
                                />
                              )}
                              <div className="ci-photo-preview-meta">
                                <strong className="ci-photo-name">{photo.name}</strong>
                                <small>{formatFileSize(photo.size)} · Sẽ tải lên an toàn khi xác nhận</small>
                                <div className="ci-photo-actions">
                                  <label htmlFor="ci-photo-input" className="button quiet">Đổi ảnh khác</label>
                                  <button
                                    type="button"
                                    className="button outline ci-remove-photo"
                                    disabled={submitAction.busy}
                                    onClick={removeSelectedPhoto}
                                  >
                                    <Trash2 size={15} aria-hidden="true" /> Gỡ ảnh
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                        {photoError && <Feedback error={photoError} />}
                      </div>

                      <div className="ci-field-group">
                        <div className="ci-field-head">
                          <label htmlFor="ci-note-input">3. Ghi chú chuyến đi (tùy chọn)</label>
                          <small>{note.length}/500 ký tự</small>
                        </div>
                        <textarea
                          id="ci-note-input"
                          name="note"
                          maxLength={500}
                          rows={3}
                          disabled={submitAction.busy}
                          value={note}
                          onChange={e => setNote(e.target.value)}
                          placeholder="Ghi lại cảm xúc, ánh sáng buổi sớm, hay chi tiết khiến bạn ấn tượng…"
                        />
                      </div>

                      <div className="ci-submit-row">
                        <button
                          type="submit"
                          className="button primary ci-submit-btn"
                          disabled={submitAction.busy || locateAction.busy || !canSubmit}
                        >
                          <Stamp size={18} aria-hidden="true" />
                          {submitAction.busy ? 'Đang đóng dấu…' : 'Xác nhận đóng dấu check-in'}
                        </button>
                        <Feedback error={submitAction.error} message={submitAction.message} />
                      </div>
                    </form>
                  </div>

                  <aside className="ci-surface ci-confirm-aside">
                    <CheckInConfirmMap
                      heritageName={pick.ten}
                      heritageLat={pick.viDo}
                      heritageLng={pick.kinhDo}
                      radiusMeters={effectiveRadius}
                      userLat={gps?.latitude}
                      userLng={gps?.longitude}
                      userAccuracy={gps?.accuracy}
                      inRadius={gps ? !outOfRadius : undefined}
                      distanceMeters={effectiveDistance}
                    />
                    <div className="ci-privacy-card">
                      <ShieldCheck size={18} aria-hidden="true" />
                      <div>
                        <strong>Quyền riêng tư được bảo vệ</strong>
                        <p>
                          Vị trí GPS chỉ phục vụ xác thực bán kính. Bản đồ dấu chân và lịch sử chỉ hiển thị tọa độ di sản cùng ảnh riêng tư dành riêng cho tài khoản của bạn.
                        </p>
                      </div>
                    </div>
                  </aside>
                </>
              )}
            </div>
          )}

          {step === 3 && completed && (
            <div className="ci-surface ci-stamp-success" aria-live="polite">
              <div className="ci-passport-seal" aria-hidden="true">
                <div className="ci-seal-ring">
                  <span>HỘ CHIẾU DI SẢN</span>
                  <Stamp size={30} strokeWidth={1.6} />
                  <strong>ĐÃ ĐÓNG DẤU</strong>
                </div>
              </div>

              <p className="ci-kicker">Bước 3 · Hoàn tất</p>
              <h2 ref={flowHeadingRef} tabIndex={-1}>Chúc mừng! Đã ghi dấu tại {completed.tenDiSan}</h2>
              <p className="ci-stamp-sub">
                Con dấu đã được lưu vào hộ chiếu. Các thử thách phù hợp sẽ tự cập nhật.
              </p>
              <StampRewards id={completed.receipt.checkInId} />

              <dl className="ci-receipt-grid">
                <div>
                  <dt>Ngày địa phương</dt>
                  <dd>{vnDate(completed.receipt.ngayDiaPhuong ?? completed.receipt.thoiGianUtc)}</dd>
                </div>
                <div>
                  <dt>Giờ đóng dấu</dt>
                  <dd>{formatVnTime(completed.receipt.thoiGianUtc) || '—'}</dd>
                </div>
                <div>
                  <dt>Khoảng cách xác thực</dt>
                  <dd>{formatDistance(completed.receipt.khoangCachM)} / {completed.receipt.banKinhApDungM} m</dd>
                </div>
                {completed.tinhThanh && (
                  <div>
                    <dt>Tỉnh thành</dt>
                    <dd>{completed.tinhThanh}</dd>
                  </div>
                )}
              </dl>

              {completed.ghiChu && (
                <blockquote className="ci-stamp-quote">“{completed.ghiChu}”</blockquote>
              )}

              {hasPrivatePhoto(completed.anhPath) && (
                <div className="ci-stamp-photo">
                  <ProtectedPhoto path={completed.anhPath} alt={`Ảnh check-in tại ${completed.tenDiSan}`} />
                </div>
              )}

              <div className="ci-stamp-actions">
                <Link className="button primary" to="/nhiem-vu">
                  <Award size={17} aria-hidden="true" /> Xem tiến độ thử thách
                </Link>
                {!trip.requested && <Link className="button outline" to={journalUrl(undefined, undefined, completed.receipt.checkInId)}>
                  <BookOpen size={17} aria-hidden="true" /> Viết sổ tay hành trình
                </Link>}
                <button
                  type="button"
                  className="button outline"
                  onClick={() => {
                    setMapFocusId(completed.diSanId)
                    setTab('map')
                  }}
                >
                  <MapIcon size={17} aria-hidden="true" /> Xem bản đồ dấu chân
                </button>
                {trip.requested ? <Link className="button quiet" to="/check-in">Check-in di sản khác</Link>
                  : <button type="button" className="button quiet" onClick={startAnotherCheckIn}>
                    Check-in di sản khác
                  </button>}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'history' && (
        <section
          id={`${tabBaseId}-panel-history`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-history`}
          className="ci-panel"
        >
          <div className="ci-surface ci-history-toolbar">
            <label className="ci-search-field">
              <span>Tìm trong lịch sử check-in</span>
              <div className="ci-input-icon">
                <Search size={17} aria-hidden="true" />
                <input
                  type="search"
                  maxLength={100}
                  value={historySearch}
                  onChange={e => { setHistorySearch(e.target.value); setHistoryPage(1) }}
                  placeholder="Tên di sản, tỉnh thành hoặc ghi chú…"
                />
              </div>
            </label>

            <div className="ci-toolbar-actions">
              <div className="ci-mode-switch" role="group" aria-label="Lọc ảnh kỷ niệm">
                <button
                  type="button"
                  className={`ci-mode-btn ${!photoOnly ? 'is-active' : ''}`}
                  aria-pressed={!photoOnly}
                  onClick={() => { setPhotoOnly(false); setHistoryPage(1) }}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  className={`ci-mode-btn ${photoOnly ? 'is-active' : ''}`}
                  aria-pressed={photoOnly}
                  onClick={() => { setPhotoOnly(true); setHistoryPage(1) }}
                >
                  <Images size={15} aria-hidden="true" /> Chỉ có ảnh
                </button>
              </div>

              <div className="ci-mode-switch" role="group" aria-label="Kiểu hiển thị lịch sử">
                <button
                  type="button"
                  className={`ci-mode-btn ${historyView === 'timeline' ? 'is-active' : ''}`}
                  aria-pressed={historyView === 'timeline'}
                  onClick={() => setHistoryView('timeline')}
                >
                  <List size={15} aria-hidden="true" /> Dòng thời gian
                </button>
                <button
                  type="button"
                  className={`ci-mode-btn ${historyView === 'album' ? 'is-active' : ''}`}
                  aria-pressed={historyView === 'album'}
                  onClick={() => setHistoryView('album')}
                >
                  <LayoutGrid size={15} aria-hidden="true" /> Lưới album
                </button>
              </div>
            </div>
          </div>

          <LoadState {...history} retry={history.reload} />

          {history.data && history.data.muc.length > 0 && (
            <>
              <div className={historyView === 'album' ? 'ci-album-grid' : 'ci-timeline-list'}>
                {history.data.muc.map(row => {
                  const hasPhoto = hasPrivatePhoto(row.anhPath)
                  return (
                    <article className={`ci-surface ci-history-card ${hasPhoto ? 'has-photo' : ''}`} key={row.checkInId}>
                      <div className="ci-history-media">
                        {hasPhoto ? (
                          <ProtectedPhoto path={row.anhPath!} alt={`Ảnh kỷ niệm tại ${row.tenDiSan}`} />
                        ) : (
                          <Cover
                            slug={row.slugDiSan ?? ''}
                            path={row.anhBiaDiSan ?? undefined}
                            alt={row.tenDiSan}
                          />
                        )}
                        <span className="ci-history-badge">
                          {hasPhoto ? 'Ảnh riêng tư' : 'Ảnh di sản'}
                        </span>
                      </div>

                      <div className="ci-history-body">
                        <div className="ci-history-meta">
                          <span>
                            <Calendar size={14} aria-hidden="true" /> {vnDate(row.ngayDiaPhuong ?? row.thoiGianUtc)}
                            {formatVnTime(row.thoiGianUtc) && ` · ${formatVnTime(row.thoiGianUtc)}`}
                          </span>
                          <span>Cách tâm {formatDistance(row.khoangCachM)}</span>
                        </div>

                        <h3>
                          {row.slugDiSan ? (
                            <Link to={`/di-san/${row.slugDiSan}`}>{row.tenDiSan}</Link>
                          ) : (
                            row.tenDiSan
                          )}
                        </h3>

                        {(row.tinhThanh || row.loaiDiSan) && (
                          <p className="ci-history-place">
                            <MapPin size={14} aria-hidden="true" />
                            {[row.tinhThanh, row.loaiDiSan].filter(Boolean).join(' · ')}
                          </p>
                        )}

                        {row.ghiChu && <p className="ci-history-note">{row.ghiChu}</p>}

                        <div className="ci-history-links">
                          <button
                            type="button"
                            className="ci-inline-link"
                            onClick={() => {
                              setMapFocusId(row.diSanId)
                              setTab('map')
                            }}
                          >
                            <MapIcon size={14} aria-hidden="true" /> Xem trên bản đồ
                          </button>
                          <Link className="ci-inline-link" to={`/check-in?checkInId=${row.checkInId}`}>Xem check-in</Link>
                          <Link className="ci-inline-link" to={journalUrl(row.hanhTrinhId, undefined, row.checkInId)}>
                            <BookOpen size={14} aria-hidden="true" /> Ghi vào sổ tay
                          </Link>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>

              <Pager
                page={historyPage}
                total={history.data.tong}
                size={history.data.kichThuoc}
                change={setHistoryPage}
                label="Trang lịch sử check-in"
              />
            </>
          )}

          {history.data?.tong === 0 && (
            <div className="ci-surface">
              <Empty title={photoOnly || historySearch.trim() ? 'Chưa có check-in nào khớp bộ lọc.' : 'Hộ chiếu của bạn chưa có dấu chân nào.'}>
                {photoOnly || historySearch.trim() ? (
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => { setPhotoOnly(false); setHistorySearch(''); setHistoryPage(1) }}
                  >
                    Xóa bộ lọc
                  </button>
                ) : (
                  <button type="button" className="button primary" onClick={() => setTab('checkin')}>
                    <Stamp size={17} aria-hidden="true" /> Bắt đầu check-in đầu tiên
                  </button>
                )}
              </Empty>
            </div>
          )}
        </section>
      )}

      {tab === 'map' && (
        <section
          id={`${tabBaseId}-panel-map`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-map`}
          className="ci-panel"
        >
          <LoadState {...footprints} retry={footprints.reload} />
          {footprints.data && (
            <CheckInFootprintsMap
              footprints={footprints.data}
              focusHeritageId={mapFocusId}
              onStartCheckIn={() => setTab('checkin')}
            />
          )}
        </section>
      )}
    </div>
  )
}
