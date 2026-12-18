import { useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, Map as MapIcon, MapPin } from 'lucide-react'
import { Feedback } from '../../shared/ui'
import { useAction } from '../../shared/hooks'
import { position } from '../checkins/position'
import { formatCoordinate, parseCoordinate } from './contributionModel'

const vietnamCenter: L.LatLngTuple = [16.0544, 108.2022]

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
      : { name: 'nguồn bản đồ', attribution: import.meta.env.VITE_TRIP_MAP_TILE_ATTRIBUTION?.trim() ?? '' }
  return [{ ...custom, url }, ...sources.filter(source => source.url !== url)]
}

function createPinIcon() {
  const el = document.createElement('span')
  el.className = 'ct-map-pin'
  el.innerHTML = '<span class="ct-map-pin-core"></span>'
  return L.divIcon({
    className: 'ct-map-pin-host',
    html: el,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  })
}

type Props = {
  lat: string
  lng: string
  label?: string
  readonly?: boolean
  disabled?: boolean
  onChange?: (lat: string, lng: string) => void
}

export function ContributionMapPicker({ lat, lng, label, readonly = false, disabled = false, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null)
  const onChangeRef = useRef(onChange)
  const disabledRef = useRef(disabled)
  const readonlyRef = useRef(readonly)
  const [streetMap, setStreetMap] = useState(import.meta.env.VITE_TRIP_MAP_TILES !== 'off')
  const [sources] = useState(() => tileSources(window.location.hostname))
  const [sourceIndex, setSourceIndex] = useState(0)
  const [tilesFailed, setTilesFailed] = useState(false)
  const gps = useAction()

  const source = sources[sourceIndex]
  const parsedLat = parseCoordinate(lat, -90, 90)
  const parsedLng = parseCoordinate(lng, -180, 180)
  const hasCoord = parsedLat !== undefined && parsedLng !== undefined

  useEffect(() => {
    onChangeRef.current = onChange
    disabledRef.current = disabled
    readonlyRef.current = readonly
  }, [onChange, disabled, readonly])

  useEffect(() => {
    if (!host.current) return
    const initialCenter: L.LatLngTuple = parsedLat !== undefined && parsedLng !== undefined
      ? [parsedLat, parsedLng]
      : vietnamCenter
    const initialZoom = parsedLat !== undefined && parsedLng !== undefined ? 14 : 6

    const instance = L.map(host.current, {
      scrollWheelZoom: false,
      maxZoom: 19,
      dragging: true,
    }).setView(initialCenter, initialZoom)
    map.current = instance

    instance.on('click', (event: L.LeafletMouseEvent) => {
      if (readonlyRef.current || disabledRef.current) return
      const nextLat = formatCoordinate(event.latlng.lat)
      const nextLng = formatCoordinate(event.latlng.lng)
      onChangeRef.current?.(nextLat, nextLng)
    })

    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }))
    observer.observe(host.current)

    return () => {
      observer.disconnect()
      marker.current?.remove()
      marker.current = null
      instance.remove()
      map.current = null
    }
    // Initialize Leaflet instance once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

    if (!hasCoord || parsedLat === undefined || parsedLng === undefined) {
      if (marker.current) {
        marker.current.remove()
        marker.current = null
      }
      return
    }

    const pos: L.LatLngTuple = [parsedLat, parsedLng]
    if (!marker.current) {
      const m = L.marker(pos, {
        draggable: !readonly && !disabled,
        icon: createPinIcon(),
        title: label ?? 'Vị trí di sản',
      })
      m.on('dragend', () => {
        if (readonlyRef.current || disabledRef.current) return
        const ll = m.getLatLng()
        onChangeRef.current?.(formatCoordinate(ll.lat), formatCoordinate(ll.lng))
      })
      m.addTo(instance)
      marker.current = m
    } else {
      marker.current.setLatLng(pos)
      if (!readonly && !disabled) {
        marker.current.dragging?.enable()
      } else {
        marker.current.dragging?.disable()
      }
    }

    const currentZoom = instance.getZoom()
    instance.setView(pos, currentZoom < 12 ? 14 : currentZoom, { animate: false })
  }, [hasCoord, parsedLat, parsedLng, readonly, disabled, label])

  async function locateMe() {
    await gps.run(async () => {
      const coords = await position()
      const nextLat = formatCoordinate(coords.latitude)
      const nextLng = formatCoordinate(coords.longitude)
      onChange?.(nextLat, nextLng)
      map.current?.setView([coords.latitude, coords.longitude], 15, { animate: true })
    }, 'Đã xác định và ghim tọa độ hiện tại trên bản đồ.')
  }

  return (
    <div className={`ct-map-shell${readonly ? ' is-readonly' : ''}`}>
      <div className="ct-map-toolbar">
        <div className="ct-map-heading">
          <MapPin size={16} />
          <span>
            {readonly
              ? (label ? `Vị trí tham chiếu: ${label}` : 'Vị trí tọa độ đã chọn')
              : 'Bản đồ chọn tọa độ di sản'}
          </span>
        </div>
        <div className="ct-map-actions">
          {!readonly && (
            <button
              type="button"
              className="button outline ct-btn-compact"
              disabled={disabled || gps.busy}
              onClick={() => void locateMe()}
            >
              <LocateFixed size={15} />
              {gps.busy ? 'Đang định vị…' : 'Vị trí hiện tại'}
            </button>
          )}
          <button
            type="button"
            className="button quiet ct-btn-compact"
            onClick={() => {
              setTilesFailed(false)
              setSourceIndex(0)
              setStreetMap(v => !v)
            }}
          >
            <MapIcon size={15} />
            {streetMap ? 'Ẩn nền đường' : 'Hiện nền đường'}
          </button>
        </div>
      </div>

      <div
        ref={host}
        className={`ct-map-canvas${readonly ? ' ct-map-canvas-compact' : ''}`}
        role="application"
        aria-label={readonly ? 'Bản đồ vị trí di sản' : 'Bản đồ tương tác chọn tọa độ di sản'}
      />

      <div className="ct-map-footer">
        <small>
          {hasCoord && parsedLat !== undefined && parsedLng !== undefined
            ? `Ghim hiện tại: ${parsedLat.toFixed(6)}, ${parsedLng.toFixed(6)}`
            : readonly
              ? 'Chưa có tọa độ hiển thị.'
              : 'Nhấn trực tiếp lên bản đồ để thả ghim, kéo ghim để chỉnh tinh, hoặc nhập tay bên dưới.'}
        </small>
        {streetMap && tilesFailed && (
          <small role="status">
            Một số ô nền từ {source.name} chưa tải được; bạn vẫn có thể chọn hoặc nhập tọa độ bình thường.
          </small>
        )}
      </div>

      {!readonly && <Feedback error={gps.error} message={gps.message} />}
    </div>
  )
}
