import { useEffect, useMemo, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ArrowRight, BookOpen, Calendar, MapPin, ShieldCheck, Stamp } from 'lucide-react'
import { Link } from 'react-router-dom'
import { privateMedia } from '../../shared/api'
import { vnDate } from '../../shared/format'
import { Cover, Empty, ProtectedPhoto } from '../../shared/ui'
import type { CheckInFootprints, CheckInMapPoint } from './checkin-types'
import { getMapTileSources, hasPrivatePhoto, hasValidCoords } from './checkin-types'

type Props = {
  footprints: CheckInFootprints
  focusHeritageId?: number
  onStartCheckIn: () => void
}

const DEFAULT_CENTER: L.LatLngTuple = [16.05, 108.22]

function makePinNode(count: number, selected: boolean) {
  const wrapper = document.createElement('div')
  Object.assign(wrapper.style, {
    position: 'relative',
    width: '40px',
    height: '40px',
  })

  const badge = document.createElement('span')
  badge.textContent = count > 1 ? String(count) : '✓'
  Object.assign(badge.style, {
    display: 'grid',
    placeItems: 'center',
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    border: selected ? '3px solid #f3d797' : '2px solid #fcf6e9',
    borderRadius: '50%',
    background: selected ? '#8e2538' : '#56232c',
    color: '#fcf6e9',
    fontWeight: '700',
    fontSize: '13px',
    overflow: 'hidden',
    boxShadow: selected ? '0 0 0 4px rgba(178, 138, 71, 0.35), 0 4px 12px rgba(34, 15, 22, 0.45)' : '0 3px 10px rgba(34, 15, 22, 0.35)',
  })
  wrapper.append(badge)

  if (count > 1) {
    const pill = document.createElement('span')
    pill.textContent = `${count}×`
    Object.assign(pill.style, {
      position: 'absolute',
      top: '-5px',
      right: '-6px',
      minWidth: '20px',
      height: '18px',
      padding: '0 4px',
      borderRadius: '999px',
      background: '#b28a47',
      color: '#fff',
      fontSize: '10px',
      fontWeight: '700',
      lineHeight: '18px',
      textAlign: 'center',
      border: '1.5px solid #fcf6e9',
      pointerEvents: 'none',
    })
    wrapper.append(pill)
  }

  return { wrapper, badge }
}

function popupContent(point: CheckInMapPoint) {
  const box = document.createElement('div')
  const title = document.createElement('strong')
  title.textContent = point.tenDiSan
  const meta = document.createElement('div')
  meta.textContent = `${point.tinhThanh} · ${point.soLanCheckIn} lần check-in`
  const date = document.createElement('small')
  date.textContent = `Gần nhất: ${vnDate(point.lanCuoiNgay ?? point.lanCuoiUtc)}`
  box.append(title, meta, date)
  return box
}

export function CheckInFootprintsMap({ footprints, focusHeritageId, onStartCheckIn }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const [province, setProvince] = useState('')
  const [showTrail, setShowTrail] = useState(true)
  const [streetMap, setStreetMap] = useState(import.meta.env.VITE_TRIP_MAP_TILES !== 'off')
  const [sources] = useState(() => getMapTileSources(window.location.hostname))
  const [sourceIndex, setSourceIndex] = useState(0)
  const [tilesFailed, setTilesFailed] = useState(false)
  const [selectedId, setSelectedId] = useState<number | undefined>(focusHeritageId)
  const source = sources[sourceIndex]

  const provinces = useMemo(
    () => [...new Set(footprints.diemDaDen.map(p => p.tinhThanh).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')),
    [footprints.diemDaDen],
  )
  const activeProvince = provinces.includes(province) ? province : ''

  const visiblePoints = useMemo(
    () => footprints.diemDaDen.filter(p => !activeProvince || p.tinhThanh === activeProvince),
    [footprints.diemDaDen, activeProvince],
  )

  const visibleTrail = useMemo(
    () => footprints.hanhTrinh.filter(item => !activeProvince || item.tinhThanh === activeProvince),
    [footprints.hanhTrinh, activeProvince],
  )

  const selectedPoint = useMemo(() => {
    const requested = selectedId ?? focusHeritageId
    return visiblePoints.find(p => p.diSanId === requested) ?? visiblePoints[0]
  }, [visiblePoints, selectedId, focusHeritageId])

  useEffect(() => {
    if (!host.current) return
    const instance = L.map(host.current, { scrollWheelZoom: false, maxZoom: 19 }).setView(DEFAULT_CENTER, 6)
    map.current = instance
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }))
    observer.observe(host.current)
    return () => {
      observer.disconnect()
      instance.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    const instance = map.current
    if (!instance || !streetMap) return
    const layer = L.tileLayer(source.url, {
      attribution: source.attribution,
      maxNativeZoom: 19,
      maxZoom: 19,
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
  }, [streetMap, source, sourceIndex, sources.length])

  useEffect(() => {
    const instance = map.current
    if (!instance) return
    const group = L.layerGroup().addTo(instance)
    const abort = new AbortController()
    const objectUrls: string[] = []
    const allBounds: L.LatLngTuple[] = []

    if (showTrail) {
      const pathCoords: L.LatLngTuple[] = []
      for (const item of visibleTrail) {
        if (!hasValidCoords(item.tamViDo, item.tamKinhDo)) continue
        pathCoords.push([item.tamViDo, item.tamKinhDo])
      }
      if (pathCoords.length > 1) {
        L.polyline(pathCoords, {
          color: '#8e2538',
          weight: 2.5,
          opacity: 0.72,
          dashArray: '4 8',
        }).addTo(group)
      }
    }

    for (const point of visiblePoints) {
      if (!hasValidCoords(point.tamViDo, point.tamKinhDo)) continue
      const pos: L.LatLngTuple = [point.tamViDo, point.tamKinhDo]
      allBounds.push(pos)

      const isSelected = selectedPoint?.diSanId === point.diSanId
      const { wrapper, badge } = makePinNode(point.soLanCheckIn, isSelected)

      L.marker(pos, {
        title: point.tenDiSan,
        alt: point.tenDiSan,
        zIndexOffset: isSelected ? 600 : 200,
        icon: L.divIcon({
          className: '',
          html: wrapper,
          iconSize: [40, 40],
          iconAnchor: [20, 20],
          popupAnchor: [0, -22],
        }),
      })
        .bindPopup(popupContent(point))
        .on('click', () => setSelectedId(point.diSanId))
        .addTo(group)

      if (hasPrivatePhoto(point.anhGanNhatPath)) {
        void privateMedia(point.anhGanNhatPath, abort.signal).then(blob => {
          if (abort.signal.aborted) return
          const url = URL.createObjectURL(blob)
          objectUrls.push(url)
          const img = document.createElement('img')
          img.alt = ''
          img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block'
          img.onload = () => badge.replaceChildren(img)
          img.src = url
        }).catch(() => { /* Giữ nguyên ghim dấu mộc khi ảnh chưa tải được. */ })
      }
    }

    if (allBounds.length > 0) {
      instance.fitBounds(L.latLngBounds(allBounds), { padding: [40, 40], maxZoom: 13, animate: false })
    } else {
      instance.setView(DEFAULT_CENTER, 6, { animate: false })
    }

    return () => {
      abort.abort()
      group.remove()
      objectUrls.forEach(url => URL.revokeObjectURL(url))
    }
  }, [visiblePoints, visibleTrail, showTrail, selectedPoint?.diSanId])

  if (footprints.diemDaDen.length === 0) {
    return (
      <div className="ci-surface">
        <Empty title="Bản đồ dấu chân đang chờ điểm dừng đầu tiên">
          <p className="ci-empty-copy">
            Sau mỗi lần check-in tại di sản, con dấu hành trình của bạn sẽ xuất hiện ngay trên bản đồ này.
          </p>
          <button type="button" className="button primary" onClick={onStartCheckIn}>
            <Stamp size={17} aria-hidden="true" /> Ghi dấu điểm đầu tiên
          </button>
        </Empty>
      </div>
    )
  }

  return (
    <div className="ci-footprints-layout">
      <div className="ci-surface ci-map-panel">
        <div className="ci-map-controls">
          <label className="ci-inline-field">
            <span>Lọc theo tỉnh thành</span>
            <select value={activeProvince} onChange={e => setProvince(e.target.value)}>
              <option value="">Tất cả tỉnh thành ({provinces.length})</option>
              {provinces.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <div className="ci-map-toggles">
            <button
              type="button"
              className={`ci-chip-btn ${showTrail ? 'is-active' : ''}`}
              aria-pressed={showTrail}
              onClick={() => setShowTrail(value => !value)}
            >
              {showTrail ? 'Đang nối đường dấu chân' : 'Hiện đường dấu chân'}
            </button>
            <button
              type="button"
              className="ci-chip-btn"
              onClick={() => {
                setTilesFailed(false)
                setSourceIndex(0)
                setStreetMap(value => !value)
              }}
            >
              {streetMap ? 'Ẩn nền đường phố' : 'Hiện nền đường phố'}
            </button>
          </div>
        </div>

        <div
          ref={host}
          className="ci-leaflet-canvas ci-footprints-canvas"
          aria-label="Bản đồ các di sản bạn đã check-in"
        />

        <div className="ci-map-footer">
          <p className="ci-privacy-note">
            <ShieldCheck size={16} aria-hidden="true" />
            Mỗi ghim đặt tại tọa độ trung tâm di sản để bảo vệ vị trí GPS riêng tư của bạn.
          </p>
          {streetMap && tilesFailed && (
            <small className="ci-map-hint" role="status">
              Một số ô nền từ {source.name} chưa tải được. Các điểm dấu chân vẫn hiển thị bình thường.
            </small>
          )}
        </div>

        <div className="ci-footprint-chips" role="list" aria-label="Danh sách di sản đã ghé">
          {visiblePoints.map(point => (
            <button
              key={point.diSanId}
              type="button"
              role="listitem"
              className={`ci-place-pill ${selectedPoint?.diSanId === point.diSanId ? 'is-selected' : ''}`}
              onClick={() => setSelectedId(point.diSanId)}
            >
              <MapPin size={14} aria-hidden="true" />
              <span>{point.tenDiSan}</span>
              <small>{point.soLanCheckIn}×</small>
            </button>
          ))}
        </div>
      </div>

      {selectedPoint && (
        <aside className="ci-surface ci-footprint-detail" aria-label="Chi tiết dấu chân di sản">
          <div className="ci-detail-media">
            {hasPrivatePhoto(selectedPoint.anhGanNhatPath) ? (
              <ProtectedPhoto path={selectedPoint.anhGanNhatPath} alt={selectedPoint.tenDiSan} />
            ) : (
              <Cover
                slug={selectedPoint.slugDiSan ?? ''}
                path={selectedPoint.anhBiaDiSan ?? undefined}
                alt={selectedPoint.tenDiSan}
              />
            )}
            <span className="ci-stamp-pill">
              <Stamp size={14} aria-hidden="true" /> {selectedPoint.soLanCheckIn} lượt đóng dấu
            </span>
          </div>

          <div className="ci-detail-body">
            <p className="ci-detail-meta">
              <span>{selectedPoint.tinhThanh}</span>
              <span>·</span>
              <span>{selectedPoint.loaiDiSan}</span>
            </p>
            <h3>{selectedPoint.tenDiSan}</h3>

            <dl className="ci-detail-dates">
              <div>
                <dt><Calendar size={14} aria-hidden="true" /> Lần gần nhất</dt>
                <dd>{vnDate(selectedPoint.lanCuoiNgay ?? selectedPoint.lanCuoiUtc)}</dd>
              </div>
              {selectedPoint.soLanCheckIn > 1 && selectedPoint.lanDauNgay && (
                <div>
                  <dt><Calendar size={14} aria-hidden="true" /> Lần đầu ghé</dt>
                  <dd>{vnDate(selectedPoint.lanDauNgay)}</dd>
                </div>
              )}
            </dl>

            {selectedPoint.ghiChuGanNhat && (
              <blockquote className="ci-detail-quote">“{selectedPoint.ghiChuGanNhat}”</blockquote>
            )}

            <div className="ci-detail-links">
              {selectedPoint.slugDiSan && (
                <Link className="button outline" to={`/di-san/${selectedPoint.slugDiSan}`}>
                  Đọc câu chuyện <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
              <Link className="button quiet" to="/so-tay">
                <BookOpen size={15} aria-hidden="true" /> Viết sổ tay
              </Link>
            </div>
          </div>
        </aside>
      )}
    </div>
  )
}
