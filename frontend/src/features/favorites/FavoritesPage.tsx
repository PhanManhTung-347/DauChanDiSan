import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  BedDouble,
  CalendarPlus,
  Check,
  Compass,
  Heart,
  Landmark,
  MapPin,
  Search,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { mediaUrl, qs } from '../../shared/api'
import { money, vnDate } from '../../shared/format'
import { useResource } from '../../shared/hooks'
import { Pager } from '../../shared/Pager'
import type { Page, Trip } from '../../shared/types'
import { Cover, Empty, LoadState } from '../../shared/ui'
import { experienceIllustration } from '../experiences/experienceMedia'
import { FavoriteButton } from './FavoriteButton'
import { useFavorites } from './favoritesContext'
import {
  favoriteDetailPath,
  favoriteKey,
  favoriteKindLabels,
} from './favoriteTypes'
import type {
  FavoriteItem,
  FavoriteKind,
  FavoriteListResponse,
  FavoriteStats,
} from './favoriteTypes'
import './favorites.css'

const PAGE_SIZE = 12

const UNIT_LABELS: Record<string, string> = {
  NGUOI_LUOT: 'người',
  PHONG_DEM: 'phòng/đêm',
  NGUOI_BUA: 'người/bữa',
  MON: 'món',
}

const KIND_TABS: { id: '' | FavoriteKind; label: string; icon: typeof Heart }[] = [
  { id: '', label: 'Tất cả', icon: Heart },
  { id: 'DI_SAN', label: 'Di sản', icon: Landmark },
  { id: 'TRAI_NGHIEM', label: 'Trải nghiệm', icon: Sparkles },
  { id: 'LUU_TRU', label: 'Lưu trú', icon: BedDouble },
  { id: 'AN_UONG', label: 'Ăn uống', icon: Utensils },
]

function FavoriteCover({ item }: { item: FavoriteItem }) {
  const [failed, setFailed] = useState(false)

  if (item.loai === 'DI_SAN') {
    return <Cover slug={item.slug} path={item.anhBiaPath ?? undefined} alt={item.ten} />
  }

  if (item.loai === 'TRAI_NGHIEM') {
    const cover = item.anhBiaPath && !item.anhBiaPath.startsWith('demo/')
      ? mediaUrl(item.anhBiaPath)
      : undefined
    const fallback = experienceIllustration(item.slug)
    const src = !failed && cover ? cover : fallback?.src
    if (src) {
      return (
        <img
          src={src}
          alt={item.ten}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )
    }
    return (
      <div className="fav-cover-fallback" aria-hidden="true">
        <Sparkles size={34} strokeWidth={1.3} />
      </div>
    )
  }

  const safeServicePhoto =
    item.anhBiaPath &&
    /^\/images\/dich-vu\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+$/i.test(item.anhBiaPath) &&
    !item.anhBiaPath.includes('..')
      ? item.anhBiaPath
      : null

  if (safeServicePhoto && !failed) {
    return (
      <img
        src={safeServicePhoto}
        alt={item.ten}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    )
  }

  return (
    <div className="fav-cover-fallback" aria-hidden="true">
      {item.loai === 'AN_UONG' ? (
        <Utensils size={34} strokeWidth={1.3} />
      ) : (
        <BedDouble size={34} strokeWidth={1.3} />
      )}
    </div>
  )
}

function formatPrice(item: FavoriteItem) {
  if (item.gia == null) return null
  if (item.gia === 0) return 'Miễn phí'
  const unit = item.donVi ? UNIT_LABELS[item.donVi] : undefined
  return unit ? `${money(item.gia)} / ${unit}` : money(item.gia)
}

function tripDayCount(trip: Trip): number {
  const start = Date.parse(trip.ngayBatDau)
  const end = Date.parse(trip.ngayKetThuc)
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 1
  return Math.max(1, Math.min(90, Math.round((end - start) / 86400000) + 1))
}

function TripPlanDialog({
  selectedKeys,
  onClose,
}: {
  selectedKeys: string[]
  onClose: () => void
}) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const navigate = useNavigate()
  const trips = useResource<Page<Trip>>('/hanh-trinh?trang=1')
  const [mode, setMode] = useState<'new' | 'existing'>('new')
  const [tripId, setTripId] = useState<string>('')
  const [day, setDay] = useState(1)

  const editableTrips = useMemo(
    () => (trips.data?.muc ?? []).filter(t => t.trangThai !== 'DA_HUY'),
    [trips.data],
  )
  const chosenTrip = editableTrips.find(t => String(t.hanhTrinhId) === tripId)
  const maxDay = mode === 'existing' && chosenTrip ? tripDayCount(chosenTrip) : 14

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  function handleConfirm() {
    const clampedDay = Math.max(1, Math.min(maxDay, day))
    const params = new URLSearchParams()
    params.set('them', selectedKeys.join(','))
    params.set('ngay', String(clampedDay))
    if (mode === 'existing' && chosenTrip) {
      params.set('hanhTrinhId', String(chosenTrip.hanhTrinhId))
    }
    onClose()
    navigate('/hanh-trinh?' + params.toString())
  }

  return (
    <dialog
      ref={dialogRef}
      className="fav-plan-dialog"
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="fav-plan-head">
        <div>
          <p className="eyebrow">CHUYỂN SANG HÀNH TRÌNH</p>
          <h2 id={titleId}>Thêm {selectedKeys.length} mục đã chọn</h2>
        </div>
        <button
          type="button"
          className="fav-dialog-close"
          aria-label="Đóng hộp thoại"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="fav-plan-modes" role="radiogroup" aria-label="Cách thêm vào hành trình">
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'new'}
          className={mode === 'new' ? 'is-active' : ''}
          onClick={() => {
            setMode('new')
            setDay(1)
          }}
        >
          <strong>Tạo hành trình mới</strong>
          <small>Mở trình lập lịch mới với toàn bộ các mục bạn vừa chọn.</small>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'existing'}
          className={mode === 'existing' ? 'is-active' : ''}
          onClick={() => {
            setMode('existing')
            if (!tripId && editableTrips[0]) setTripId(String(editableTrips[0].hanhTrinhId))
          }}
        >
          <strong>Thêm vào hành trình có sẵn</strong>
          <small>Chèn vào một chuyến đi đang lập kế hoạch mà bạn đã lưu.</small>
        </button>
      </div>

      {mode === 'existing' && (
        <div className="fav-plan-field">
          <LoadState {...trips} retry={trips.reload} />
          {trips.data && editableTrips.length === 0 ? (
            <p className="fav-plan-empty">
              Bạn chưa có hành trình đang hoạt động. Hãy chọn “Tạo hành trình mới”.
            </p>
          ) : (
            <label>
              Chọn hành trình
              <select
                value={tripId}
                onChange={event => {
                  setTripId(event.target.value)
                  setDay(1)
                }}
              >
                <option value="">Chọn một hành trình…</option>
                {editableTrips.map(t => (
                  <option key={t.hanhTrinhId} value={t.hanhTrinhId}>
                    {t.tieuDe} ({vnDate(t.ngayBatDau)} – {vnDate(t.ngayKetThuc)})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      <div className="fav-plan-field">
        <label>
          Đưa vào ngày thứ
          <select value={Math.min(day, maxDay)} onChange={event => setDay(Number(event.target.value))}>
            {Array.from({ length: maxDay }, (_, idx) => (
              <option key={idx + 1} value={idx + 1}>
                Ngày {idx + 1}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="fav-plan-actions">
        <button type="button" className="button outline" onClick={onClose}>
          Hủy
        </button>
        <button
          type="button"
          className="button primary"
          disabled={mode === 'existing' && !chosenTrip}
          onClick={handleConfirm}
        >
          Tiếp tục sang hành trình <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </dialog>
  )
}

export function FavoritesPage() {
  const [params, setParams] = useSearchParams()
  const { version } = useFavorites()

  const rawKind = params.get('loai') ?? ''
  const loai: '' | FavoriteKind =
    rawKind === 'DI_SAN' || rawKind === 'TRAI_NGHIEM' || rawKind === 'LUU_TRU' || rawKind === 'AN_UONG'
      ? rawKind
      : ''
  const tinhThanhId = params.get('tinhThanhId') ?? ''
  const q = (params.get('q') ?? '').trim().slice(0, 100)
  const rawSort = params.get('sapXep') ?? 'MOI'
  const sapXep = rawSort === 'CU' || rawSort === 'TEN' ? rawSort : 'MOI'
  const rawPage = Number(params.get('trang'))
  const trang = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 5000 ? rawPage : 1

  const stats = useResource<FavoriteStats>('/yeu-thich/thong-ke')
  const list = useResource<FavoriteListResponse>(
    '/yeu-thich/toi' +
      qs({
        loai: loai || null,
        tinhThanhId: tinhThanhId || null,
        q: q || null,
        sapXep,
        trang,
        kichThuoc: PAGE_SIZE,
      }),
  )

  const [selected, setSelected] = useState<Map<string, string>>(() => new Map())
  const [planOpen, setPlanOpen] = useState(false)

  const reloadStatsRef = useRef(stats.reload)
  const reloadListRef = useRef(list.reload)
  useEffect(() => {
    reloadStatsRef.current = stats.reload
    reloadListRef.current = list.reload
  }, [stats.reload, list.reload])

  const initialVersion = useRef(version)
  useEffect(() => {
    if (version === initialVersion.current) return
    reloadStatsRef.current()
    reloadListRef.current()
  }, [version])

  const countsByKind = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of stats.data?.nhom ?? []) map.set(row.loai, row.soLuong)
    return map
  }, [stats.data])

  const totalSaved = stats.data?.tong ?? 0
  const provinces = stats.data?.tinhThanh ?? []

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('trang' in patch)) next.delete('trang')
    setParams(next)
  }

  function resetFilters() {
    setParams({})
  }

  function toggleSelect(item: FavoriteItem) {
    const key = favoriteKey(item.loai, item.id)
    setSelected(prev => {
      const next = new Map(prev)
      if (next.has(key)) next.delete(key)
      else next.set(key, item.ten)
      return next
    })
  }

  const selectedKeys = [...selected.keys()]
  const hasFilters = !!(loai || tinhThanhId || q || sapXep !== 'MOI')

  return (
    <div className="favorites-page">
      <header className="fav-hero">
        <div className="fav-hero-copy">
          <p className="fav-eyebrow">
            <Heart size={14} fill="currentColor" aria-hidden="true" /> BỘ SƯU TẬP CÁ NHÂN
          </p>
          <h1>
            Những điều tôi yêu thích.
            <span>Lưu lại hôm nay, khám phá ngày mai.</span>
          </h1>
          <p className="fav-hero-lead">
            Gom giữ những di sản, trải nghiệm bản địa, chỗ dừng chân và quán ngon bạn muốn ghé —
            rồi ghép chúng thành một hành trình hoàn chỉnh chỉ với vài chạm.
          </p>
          <div className="fav-hero-actions">
            {selectedKeys.length > 0 ? (
              <button
                type="button"
                className="button primary"
                onClick={() => setPlanOpen(true)}
              >
                <CalendarPlus size={17} aria-hidden="true" /> Tạo hành trình từ {selectedKeys.length} mục đã chọn
              </button>
            ) : (
              <Link className="button primary" to="/hanh-trinh">
                <CalendarPlus size={17} aria-hidden="true" /> Lên kế hoạch chuyến đi
              </Link>
            )}
            <Link className="button outline" to="/kham-pha">
              <Compass size={17} aria-hidden="true" /> Tiếp tục khám phá
            </Link>
          </div>
          <dl className="fav-hero-stats" aria-label="Tổng quan bộ sưu tập">
            <div>
              <dt>Đã lưu</dt>
              <dd>{totalSaved}</dd>
            </div>
            <div>
              <dt>Tỉnh thành</dt>
              <dd>{provinces.length}</dd>
            </div>
            <div>
              <dt>Nhóm địa điểm</dt>
              <dd>{stats.data?.nhom.length ?? 0}</dd>
            </div>
          </dl>
        </div>

        <div className="fav-hero-postcards" aria-hidden="true">
          <figure className="fav-postcard fav-postcard-a">
            <img src="/images/di-san/hoi-an.webp" alt="" />
            <figcaption>Phố cổ Hội An</figcaption>
          </figure>
          <figure className="fav-postcard fav-postcard-b">
            <img src="/images/di-san/hue.webp" alt="" />
            <figcaption>Cố đô Huế</figcaption>
          </figure>
          <figure className="fav-postcard fav-postcard-c">
            <img src="/images/di-san/my-son.webp" alt="" />
            <figcaption>Thánh địa Mỹ Sơn</figcaption>
          </figure>
          <span className="fav-hero-stamp">
            SỔ TAY
            <br />
            YÊU THÍCH
          </span>
        </div>
      </header>

      <nav className="fav-tabs" aria-label="Lọc theo nhóm yêu thích">
        {KIND_TABS.map(tab => {
          const Icon = tab.icon
          const count = tab.id === '' ? totalSaved : (countsByKind.get(tab.id) ?? 0)
          const active = loai === tab.id
          return (
            <button
              key={tab.id || 'ALL'}
              type="button"
              className={`fav-tab${active ? ' is-active' : ''}`}
              aria-pressed={active}
              onClick={() => updateParams({ loai: tab.id || null })}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{tab.label}</span>
              <b className="fav-tab-count">{count}</b>
            </button>
          )
        })}
      </nav>

      <section className="surface fav-toolbar" aria-label="Tìm kiếm và sắp xếp bộ sưu tập">
        <form
          className="fav-search-form"
          key={q}
          onSubmit={event => {
            event.preventDefault()
            const nextQ = String(new FormData(event.currentTarget).get('q') ?? '').trim()
            updateParams({ q: nextQ || null })
          }}
        >
          <span className="fav-search-field">
            <Search size={17} aria-hidden="true" />
            <input
              name="q"
              type="search"
              maxLength={100}
              defaultValue={q}
              aria-label="Tìm trong bộ sưu tập"
              placeholder="Tìm tên di sản, trải nghiệm, homestay, quán ăn…"
            />
          </span>
          <button type="submit" className="button outline">
            Tìm
          </button>
        </form>

        <div className="fav-filter-selects">
          <label className="fav-select-field">
            <span>Tỉnh thành</span>
            <select
              value={tinhThanhId}
              onChange={event => updateParams({ tinhThanhId: event.target.value || null })}
            >
              <option value="">Tất cả tỉnh thành</option>
              {provinces.map(city => (
                <option key={city.tinhThanhId} value={city.tinhThanhId}>
                  {city.ten}
                </option>
              ))}
            </select>
          </label>

          <label className="fav-select-field">
            <span>Sắp xếp</span>
            <select
              value={sapXep}
              onChange={event => updateParams({ sapXep: event.target.value === 'MOI' ? null : event.target.value })}
            >
              <option value="MOI">Mới lưu nhất</option>
              <option value="CU">Lưu lâu nhất</option>
              <option value="TEN">Tên A – Z</option>
            </select>
          </label>
        </div>
      </section>

      <div className="fav-results-bar">
        <p role="status">
          {list.data
            ? `Hiển thị ${list.data.muc.length} / ${list.data.tong} mục đã lưu`
            : 'Đang tải bộ sưu tập…'}
        </p>
        <div className="fav-results-actions">
          {hasFilters && (
            <button type="button" className="button quiet" onClick={resetFilters}>
              <X size={14} aria-hidden="true" /> Xóa bộ lọc
            </button>
          )}
          {selectedKeys.length > 0 && (
            <button
              type="button"
              className="button quiet"
              onClick={() => setSelected(new Map())}
            >
              Bỏ chọn ({selectedKeys.length})
            </button>
          )}
        </div>
      </div>

      <LoadState {...stats} retry={stats.reload} />
      <LoadState {...list} retry={list.reload} />

      {list.data && list.data.muc.length > 0 && (
        <div className="fav-grid">
          {list.data.muc.map(item => {
            const key = favoriteKey(item.loai, item.id)
            const checked = selected.has(key)
            const price = formatPrice(item)
            const detailPath = favoriteDetailPath(item)
            return (
              <article
                key={key}
                className={`fav-card${checked ? ' is-selected' : ''}`}
              >
                <div className="fav-card-media">
                  <Link
                    to={detailPath}
                    className="fav-card-cover-link"
                    aria-label={`Xem chi tiết ${item.ten}`}
                  >
                    <FavoriteCover item={item} />
                  </Link>
                  <button
                    type="button"
                    className={`fav-select-check${checked ? ' is-checked' : ''}`}
                    aria-pressed={checked}
                    aria-label={checked ? `Bỏ chọn ${item.ten}` : `Chọn ${item.ten} để tạo hành trình`}
                    onClick={() => toggleSelect(item)}
                  >
                    <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                    <span>{checked ? 'Đã chọn' : 'Chọn'}</span>
                  </button>
                  <FavoriteButton
                    loai={item.loai}
                    id={item.id}
                    label={item.ten}
                    className="fav-card-heart"
                  />
                  <span className={`fav-kind-pill fav-kind-${item.loai.toLowerCase()}`}>
                    {favoriteKindLabels[item.loai]}
                  </span>
                </div>

                <div className="fav-card-body">
                  <div className="fav-card-meta">
                    {item.tinhThanh && (
                      <span>
                        <MapPin size={13} aria-hidden="true" /> {item.tinhThanh}
                      </span>
                    )}
                    {item.phanLoai && <span>· {item.phanLoai}</span>}
                  </div>
                  <h3>
                    <Link to={detailPath}>{item.ten}</Link>
                  </h3>
                  <div className="fav-card-facts">
                    {price ? (
                      <strong className="fav-card-price">{price}</strong>
                    ) : (
                      <span className="fav-card-muted">Xem chi tiết để biết thêm</span>
                    )}
                    <small>Lưu {vnDate(item.luuLucUtc)}</small>
                  </div>
                  <div className="fav-card-footer">
                    <Link className="fav-card-detail" to={detailPath}>
                      Chi tiết <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                    <Link
                      className="button outline fav-card-trip-btn"
                      to={`/hanh-trinh?them=${encodeURIComponent(key)}&ngay=1`}
                    >
                      <CalendarPlus size={14} aria-hidden="true" /> + Hành trình
                    </Link>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {list.data && list.data.muc.length === 0 && (
        <Empty
          title={
            totalSaved === 0
              ? 'Bộ sưu tập của bạn đang chờ những dấu ấn đầu tiên.'
              : 'Không tìm thấy mục nào khớp bộ lọc hiện tại.'
          }
        >
          {totalSaved === 0 ? (
            <div className="fav-empty-links">
              <Link className="button primary" to="/kham-pha">
                Khám phá di sản
              </Link>
              <Link className="button outline" to="/trai-nghiem">
                Xem trải nghiệm
              </Link>
              <Link className="button outline" to="/luu-tru-an-uong">
                Lưu trú &amp; Ăn uống
              </Link>
            </div>
          ) : (
            <button type="button" className="button outline" onClick={resetFilters}>
              Xem toàn bộ bộ sưu tập
            </button>
          )}
        </Empty>
      )}

      {list.data && list.data.tong > list.data.kichThuoc && (
        <Pager
          page={list.data.trang}
          total={list.data.tong}
          size={list.data.kichThuoc}
          change={nextPage => updateParams({ trang: nextPage > 1 ? String(nextPage) : null })}
          label="Phân trang bộ sưu tập yêu thích"
        />
      )}

      {selectedKeys.length > 0 && (
        <aside className="fav-selection-bar" aria-label="Các mục đã chọn để tạo hành trình">
          <div className="fav-selection-summary">
            <span className="fav-selection-badge">
              <Check size={15} aria-hidden="true" />
            </span>
            <div>
              <strong>Đã chọn {selectedKeys.length} mục</strong>
              <small>Sẵn sàng đưa vào lịch trình chuyến đi của bạn</small>
            </div>
          </div>
          <div className="fav-selection-actions">
            <button
              type="button"
              className="button quiet"
              onClick={() => setSelected(new Map())}
            >
              Bỏ chọn
            </button>
            <button
              type="button"
              className="button primary"
              onClick={() => setPlanOpen(true)}
            >
              Tạo hành trình <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}

      {planOpen && selectedKeys.length > 0 && (
        <TripPlanDialog
          selectedKeys={selectedKeys}
          onClose={() => setPlanOpen(false)}
        />
      )}
    </div>
  )
}
