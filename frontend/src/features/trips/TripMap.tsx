import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { vnDate } from '../../shared/format'
import { privateMedia } from '../../shared/api'
import { Cover } from '../../shared/ui'
import { STOP_PROGRESS_LABELS, type VisualStopProgress } from './tripModel'
import './tripMapProgress.css'

type Coordinates = { viDo?: number | null; kinhDo?: number | null }

export type TripMapPoint = Coordinates & {
  key?: string
  ngay?: number
  loai?: string
  ngayDuKien: string
  thuTu: number
  ten: string
  diaChi?: string | null
  gioDuKien?: string | null
  ghiChu?: string | null
  progress?: VisualStopProgress
  anhBiaPath?: string | null
  slug?: string | null
  checkInUrl?: string
  manualLabel?: string
}

export type TripMapCheckIn = Coordinates & {
  checkInId: number
  tenDiSan: string
  ngayDiaPhuong?: string | null
  thoiGianUtc: string
  anhPath?: string | null
  toaDoThamChieu?: boolean
}

type Props = {
  points: readonly TripMapPoint[]
  checkIns?: readonly TripMapCheckIn[]
  onOpenCheckIn?: (id: number) => void
  syncedDay?: string
  syncedDayLabel?: string
  highlightedKey?: string
  onSelectPoint?: (key: string) => void
  mode?: 'active' | 'summary'
  onMark?: (key: string) => void
  compact?: boolean
}

const progressColors: Record<VisualStopProgress, string> = {
  CHUA_DEN: '#737b85',
  TIEP_THEO: '#c45408',
  DA_DI: '#2365ac',
  XAC_THUC: '#20734a',
  BO_QUA: '#323740',
}
const progressStates = Object.keys(progressColors) as VisualStopProgress[]

const noCheckIns: readonly TripMapCheckIn[] = []
const defaultCenter: L.LatLngTuple = [16.05, 108.22]
const osm = {
  name: 'OpenStreetMap',
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}
const stadia = {
  name: 'Stadia Maps',
  url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png',
  attribution: '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a>'
    + ' &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' + osm.attribution,
}

function tileSources(hostname: string) {
  const sources = ['localhost', '127.0.0.1', '[::1]'].includes(hostname) ? [stadia, osm] : [osm]
  const url = import.meta.env.VITE_TRIP_MAP_TILE_URL?.trim()
  if (!url) return sources

  const custom = url.includes('stadiamaps.com/tiles/') ? stadia
    : url.includes('tile.openstreetmap.org/') ? osm
      : { name: 'nguồn đã cấu hình', attribution: import.meta.env.VITE_TRIP_MAP_TILE_ATTRIBUTION?.trim() ?? '' }
  return [{ ...custom, url }, ...sources.filter(source => source.url !== url)]
}

function mapPosition({ viDo, kinhDo }: Coordinates): L.LatLngTuple | undefined {
  if (typeof viDo !== 'number' || typeof kinhDo !== 'number'
    || !Number.isFinite(viDo) || !Number.isFinite(kinhDo)
    || Math.abs(viDo) > 90 || Math.abs(kinhDo) > 180) return undefined
  return [viDo, kinhDo]
}

function popup(title: string, subtitle: string, note?: string | null) {
  const content = document.createElement('div')
  const heading = document.createElement('strong')
  heading.textContent = title
  const detail = document.createElement('div')
  detail.textContent = subtitle
  detail.style.fontSize = '12px'
  detail.style.color = '#62594e'
  content.append(heading, detail)
  if (note) {
    const text = document.createElement('p')
    text.textContent = note
    text.style.margin = '4px 0 0'
    text.style.fontSize = '12px'
    content.append(text)
  }
  return content
}

type OpenStop = { element: HTMLDivElement; popup: L.Popup; point: TripMapPoint }

// Render into a DOM node, not Leaflet's HTML-string API. The portal reuses Cover
// and keeps action handlers current without rebuilding markers on parent renders.
function StopPopup({ stop, onMark }: { stop: OpenStop; onMark?: Props['onMark'] }) {
  const { point, element, popup } = stop
  const { key, manualLabel, checkInUrl } = point
  const state = point.progress ?? 'CHUA_DEN'
  const canMark = !!onMark && !!key && !!manualLabel
  useLayoutEffect(() => { popup.update() }, [popup, canMark])

  return createPortal(
    <div className="tp-progress-popup">
      <div className="tp-progress-heading">
        {(point.anhBiaPath || point.slug) && <div className="tp-progress-cover">
          <Cover path={point.anhBiaPath ?? undefined} slug={point.slug ?? ''} alt="" />
        </div>}
        <div>
          <strong>{point.thuTu}. {point.ten}</strong>
          <div className="tp-progress-status"><i style={{ background: progressColors[state] }} />{STOP_PROGRESS_LABELS[state]}</div>
        </div>
      </div>
      <div>Dự kiến: {point.ngay != null && `Ngày ${point.ngay} · `}{vnDate(point.ngayDuKien)}
        {point.gioDuKien && ` · ${point.gioDuKien.slice(0, 5)}`}</div>
      {point.diaChi && <div>{point.diaChi}</div>}
      <div className="tp-progress-actions">
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${point.viDo},${point.kinhDo}`}
          target="_blank" rel="noopener noreferrer" title="Chỉ đường trên Google Maps">Chỉ đường</a>
        {checkInUrl?.startsWith('/check-in?') && <a href={checkInUrl}>Check-in</a>}
        {canMark && <button type="button" onClick={() => onMark(key)}>{manualLabel}</button>}
      </div>
      {point.ghiChu && <div>{point.ghiChu}</div>}
    </div>, element,
  )
}

function pin(text: string, color: string, highlighted = false) {
  const node = document.createElement('span')
  node.textContent = text
  Object.assign(node.style, {
    display: 'grid',
    placeItems: 'center',
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    border: highlighted ? '3px solid #debd76' : '2px solid #fffdf7',
    borderRadius: '50%',
    background: color,
    color: '#fff',
    fontWeight: '700',
    fontSize: highlighted ? '13px' : '12px',
    overflow: 'hidden',
    boxShadow: highlighted ? '0 0 0 4px #8e253844, 0 4px 12px #30251d55' : '0 2px 8px #30251d44',
  })
  return node
}

export function TripMap({
  points,
  checkIns = noCheckIns,
  onOpenCheckIn,
  syncedDay,
  syncedDayLabel,
  highlightedKey,
  onSelectPoint,
  mode,
  onMark,
  compact = false,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const restorePopup = useRef<string | undefined>(undefined)
  const lastSelection = useRef<string | undefined>(undefined)
  const [openStop, setOpenStop] = useState<OpenStop>()
  const selectPoint = useEffectEvent((key: string) => onSelectPoint?.(key))
  const openCheckIn = useEffectEvent((id: number) => onOpenCheckIn?.(id))
  const boundsRef = useRef<L.LatLngBounds | null>(null)
  const wasHiddenRef = useRef(true)
  const [showAllDays, setShowAllDays] = useState(false)
  const [manualDay, setManualDay] = useState('')
  const [streetMap, setStreetMap] = useState(import.meta.env.VITE_TRIP_MAP_TILES !== 'off')
  const [sources] = useState(() => tileSources(window.location.hostname))
  const [sourceIndex, setSourceIndex] = useState(0)
  const [tilesFailed, setTilesFailed] = useState(false)
  const source = sources[sourceIndex]

  const days = useMemo(() => [...new Set([
    ...points.map(p => p.ngayDuKien),
    ...checkIns.flatMap(p => p.ngayDiaPhuong ? [p.ngayDiaPhuong] : []),
  ])].filter(Boolean).sort(), [points, checkIns])

  const activeDay = syncedDay
    ? (showAllDays ? '' : syncedDay)
    : (days.includes(manualDay) ? manualDay : '')

  const planned = useMemo(() => points
    .filter(p => !activeDay || p.ngayDuKien === activeDay)
    .slice()
    .sort((a, b) => a.ngayDuKien.localeCompare(b.ngayDuKien) || a.thuTu - b.thuTu),
  [points, activeDay])

  const visited = useMemo(() => checkIns
    .filter(p => !activeDay || p.ngayDiaPhuong === activeDay)
    .slice()
    .sort((a, b) => Date.parse(a.thoiGianUtc) - Date.parse(b.thoiGianUtc) || a.checkInId - b.checkInId),
  [checkIns, activeDay])

  const hidden = [...planned, ...visited].filter(p => !mapPosition(p)).length
  const empty = planned.length + visited.length === hidden
  const hideMap = !!mode && empty
  const mappedDays = planned.filter(mapPosition).map(p => p.ngayDuKien)
  const hasPlannedPath = mode === 'active' && mappedDays.length > new Set(mappedDays).size

  useEffect(() => {
    if (!host.current) return
    const instance = L.map(host.current, { scrollWheelZoom: false, maxZoom: 19 })
      .setView(defaultCenter, 6)
    map.current = instance
    const observer = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect
      const visible = !!rect && rect.width > 0 && rect.height > 0
      instance.invalidateSize({ pan: false })
      if (visible && wasHiddenRef.current && boundsRef.current) {
        instance.fitBounds(boundsRef.current, { padding: [36, 36], maxZoom: 15, animate: false })
        // A selection made in list view may have opened while the map had zero size.
        instance.eachLayer(layer => { if (layer instanceof L.Popup) layer.update() })
      }
      wasHiddenRef.current = !visible
    })
    observer.observe(host.current)
    return () => {
      observer.disconnect()
      instance.remove()
      boundsRef.current = null
      lastSelection.current = undefined
      map.current = null
    }
  }, [])

  useEffect(() => {
    const instance = map.current
    if (!instance || !streetMap || hideMap) return

    const layer = L.tileLayer(source.url, {
      attribution: source.attribution, maxNativeZoom: 19, maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
    })
    let loaded = 0
    let failed = 0
    layer.on('loading', () => { loaded = 0; failed = 0 })
    layer.on('tileload', () => { loaded++ })
    layer.on('tileerror', () => { failed++ })
    layer.on('load', () => {
      if (failed > 0 && loaded === 0 && sourceIndex + 1 < sources.length) {
        setSourceIndex(sourceIndex + 1)
        return
      }
      setTilesFailed(failed > 0)
    })
    layer.addTo(instance)
    return () => { layer.remove() }
  }, [streetMap, source, sourceIndex, sources.length, hideMap])

  useEffect(() => {
    const instance = map.current
    if (!instance) return
    const group = L.layerGroup().addTo(instance)
    const abort = new AbortController()
    const photos: string[] = []
    const all: L.LatLngTuple[] = []
    const checkInPath: L.LatLngTuple[] = []
    const markers = new Map<string, L.Marker>()

    const paths = new Map<string, L.LatLngTuple[]>()
    for (const p of planned) {
      const position = mapPosition(p)
      if (!position) continue
      all.push(position)
      if (mode !== 'summary') {
        const path = paths.get(p.ngayDuKien) ?? []
        path.push(position)
        paths.set(p.ngayDuKien, path)
      }

      const isHighlighted = !!highlightedKey && p.key === highlightedKey
      const state = mode ? p.progress ?? 'CHUA_DEN' : undefined
      const color = state ? progressColors[state] : (isHighlighted ? '#691627' : '#8e2538')
      const label = activeDay || p.ngay == null ? String(p.thuTu) : `${p.ngay}.${p.thuTu}`
      const title = `${p.thuTu}. ${p.ten}` + (state ? ` · ${STOP_PROGRESS_LABELS[state]}` : '')
      const size = isHighlighted ? 34 : (label.length > 2 ? 32 : 28)
      const marker = L.marker(position, {
        title,
        alt: title,
        zIndexOffset: isHighlighted ? 700 : 100,
        icon: L.divIcon({
          className: '',
          html: pin(label, color, isHighlighted),
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          popupAnchor: [0, -(size / 2 + 2)],
        }),
      })

      if (mode) {
        const element = document.createElement('div')
        marker.bindPopup(element, { maxHeight: 245, className: 'tp-progress-overlay' })
          .on('popupopen', event => setOpenStop({ element, popup: event.popup, point: p }))
          .on('popupclose', () => setOpenStop(current => current?.element === element ? undefined : current))
      } else {
        const subtitle = [
          p.ngay != null ? `Ngày ${p.ngay}` : vnDate(p.ngayDuKien),
          p.gioDuKien?.slice(0, 5),
          p.diaChi,
        ].filter(Boolean).join(' · ')
        marker.bindPopup(popup(title, subtitle, p.ghiChu))
      }

      const stopKey = p.key
      if (stopKey) marker.on('click', () => selectPoint(stopKey))
      marker.addTo(group)
      if (mode) marker.getElement()?.setAttribute('aria-label', title)
      markers.set(stopKey ?? `stop:${p.ngayDuKien}:${p.thuTu}`, marker)
    }

    const dayColors = ['#8e2538', '#2c5b6e', '#9a682c', '#2d6a4f', '#6b4c7a']
    let colorIdx = 0
    for (const path of paths.values()) {
      const color = dayColors[colorIdx % dayColors.length]
      colorIdx++
      if (path.length > 1) {
        L.polyline(path, { color, weight: 3.5, dashArray: '7 7', opacity: 0.85 }).addTo(group)
      }
    }

    for (const p of visited) {
      const position = mapPosition(p)
      if (!position) continue
      all.push(position)
      checkInPath.push(position)
      const title = 'Check-in ' + p.tenDiSan
      const markerNode = pin('📷', '#275a45')
      const detail = [
        vnDate(p.ngayDiaPhuong ?? p.thoiGianUtc),
        p.toaDoThamChieu ? 'Vị trí tham chiếu tại di sản' : 'Vị trí check-in',
      ].join(' · ')
      const marker = L.marker(position, {
        title,
        alt: title,
        zIndexOffset: 500,
        icon: L.divIcon({
          className: '',
          html: markerNode,
          iconSize: [36, 36],
          iconAnchor: [18, 18],
          popupAnchor: [0, -19],
        }),
      }).bindPopup(popup(title, detail))
        .on('click', () => openCheckIn(p.checkInId))
        .addTo(group)
      markers.set(`check-in:${p.checkInId}`, marker)

      if (p.anhPath && !p.anhPath.startsWith('demo/')) {
        void privateMedia(p.anhPath, abort.signal).then(blob => {
          if (abort.signal.aborted) return
          const url = URL.createObjectURL(blob)
          photos.push(url)
          const photo = document.createElement('img')
          photo.alt = ''
          photo.style.cssText = 'width:100%;height:100%;object-fit:cover'
          photo.onload = () => markerNode.replaceChildren(photo)
          photo.src = url
        }).catch(() => { /* Ghim máy ảnh vẫn dùng được. */ })
      }
    }

    if (!mode && checkInPath.length > 1) {
      L.polyline(checkInPath, { color: '#275a45', weight: 3, dashArray: '3 7', opacity: 0.85 }).addTo(group)
    }

    if (all.length > 0) {
      const bounds = L.latLngBounds(all)
      if (!boundsRef.current?.equals(bounds)) {
        instance.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate: false })
      }
      boundsRef.current = bounds
    } else {
      boundsRef.current = null
      instance.setView(defaultCenter, 6, { animate: false })
    }

    // A new selection takes priority. On data refresh only restore an open
    // popup, not one the user already dismissed or filtered out.
    const selected = highlightedKey && markers.has(highlightedKey) ? highlightedKey : undefined
    const changed = selected && selected !== lastSelection.current
    lastSelection.current = selected
    const key = changed ? selected : restorePopup.current
    const marker = key && markers.get(key)
    if (marker) {
      if (changed) instance.panTo(marker.getLatLng(), { animate: false })
      marker.openPopup()
    }

    return () => {
      restorePopup.current = [...markers].find(([, item]) => item.isPopupOpen())?.[0]
      abort.abort()
      group.remove()
      photos.forEach(url => URL.revokeObjectURL(url))
    }
  }, [planned, visited, activeDay, highlightedKey, mode])

  return (
    <section className="tp-map-section" aria-label="Bản đồ hành trình">
      <div className="tp-map-toolbar">
        {syncedDay ? (
          <div className="tp-map-scope" role="group" aria-label="Phạm vi hiển thị bản đồ">
            <button
              type="button"
              className="tp-pill-btn"
              aria-pressed={!showAllDays}
              onClick={() => setShowAllDays(false)}
            >
              {syncedDayLabel || vnDate(syncedDay)}
            </button>
            <button
              type="button"
              className="tp-pill-btn"
              aria-pressed={showAllDays}
              onClick={() => setShowAllDays(true)}
            >
              Tất cả ngày
            </button>
          </div>
        ) : (
          <label className="tp-map-select">
            <span>Ngày trên bản đồ</span>
            <select value={activeDay} onChange={e => setManualDay(e.target.value)}>
              <option value="">Tất cả ngày</option>
              {days.map(value => <option key={value} value={value}>{vnDate(value)}</option>)}
            </select>
          </label>
        )}
        <button
          type="button"
          hidden={hideMap}
          className="tp-ghost-btn"
          onClick={() => {
            setTilesFailed(false)
            setSourceIndex(0)
            setStreetMap(value => !value)
          }}
        >
          {streetMap ? 'Ẩn nền đường phố' : 'Hiện nền đường phố'}
        </button>
      </div>

      <div
        ref={host}
        hidden={hideMap}
        className={'tp-map-canvas' + (compact ? ' is-compact' : '')}
        aria-label="Vị trí các điểm hành trình"
      />
      {mode && openStop && <StopPopup stop={openStop} onMark={onMark} />}

      {!hideMap && <div className="tp-map-legend">
        {mode ? <>
          {progressStates.map(state =>
            <span key={state}><i style={{ background: progressColors[state] }} /> {STOP_PROGRESS_LABELS[state]}</span>)}
          {hasPlannedPath && <span><i className="tp-progress-path" /> Tuyến dự kiến theo thứ tự</span>}
          {visited.some(mapPosition) && <span>📷 Check-in đã gắn</span>}
        </> : <>
          <span><i className="tp-dot-plan" /> Đỏ rượu · tuyến dự kiến theo thứ tự</span>
          <span><i className="tp-dot-checkin" /> Xanh rêu · check-in đã gắn</span>
        </>}
      </div>}

      {!hideMap && streetMap && tilesFailed && (
        <small className="tp-map-note" role="status">
          Một số ô nền từ {source.name} chưa tải được. Các điểm có tọa độ vẫn hiển thị.
        </small>
      )}
      {hidden > 0 && (
        <small className="tp-map-note" role="status">{hidden} điểm chưa có tọa độ để ghim trên bản đồ.</small>
      )}
      {hideMap && hidden === 0 && (
        <small className="tp-map-note" role="status">
          {activeDay ? 'Không có điểm nào để hiển thị trong ngày này.'
            : 'Hành trình này chưa có điểm nào để hiển thị trên bản đồ.'}
        </small>
      )}
      {!mode && planned.length === 0 && visited.length === 0 && (
        <small className="tp-map-note">
          {syncedDay && !showAllDays
            ? 'Ngày này chưa có điểm có tọa độ. Thêm điểm đến hoặc chuyển sang Tất cả ngày.'
            : 'Thêm điểm đến hoặc gắn check-in để xem tuyến trên bản đồ.'}
        </small>
      )}
    </section>
  )
}

export default TripMap
