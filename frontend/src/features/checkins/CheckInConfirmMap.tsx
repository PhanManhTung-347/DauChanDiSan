import { useEffect, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { formatDistance, getMapTileSources, hasValidCoords } from './checkin-types'

type Props = {
  heritageName: string
  heritageLat?: number | null
  heritageLng?: number | null
  radiusMeters?: number | null
  userLat?: number | null
  userLng?: number | null
  userAccuracy?: number | null
  inRadius?: boolean
  distanceMeters?: number | null
}

function makeMarkerEl(label: string, bg: string, border = '#fcf6e9') {
  const el = document.createElement('span')
  el.textContent = label
  Object.assign(el.style, {
    display: 'grid',
    placeItems: 'center',
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    border: `2px solid ${border}`,
    borderRadius: '50%',
    background: bg,
    color: '#fff',
    fontWeight: '700',
    fontSize: '12px',
    boxShadow: '0 2px 8px rgba(45, 20, 24, 0.35)',
  })
  return el
}

export function CheckInConfirmMap({
  heritageName,
  heritageLat,
  heritageLng,
  radiusMeters,
  userLat,
  userLng,
  userAccuracy,
  inRadius,
  distanceMeters,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const [streetMap, setStreetMap] = useState(import.meta.env.VITE_TRIP_MAP_TILES !== 'off')
  const [sources] = useState(() => getMapTileSources(window.location.hostname))
  const [sourceIndex, setSourceIndex] = useState(0)
  const [tilesFailed, setTilesFailed] = useState(false)
  const source = sources[sourceIndex]

  const hasHeritage = hasValidCoords(heritageLat, heritageLng)
  const hasUser = hasValidCoords(userLat, userLng)

  useEffect(() => {
    if (!host.current) return
    const instance = L.map(host.current, { scrollWheelZoom: false, maxZoom: 19 }).setView([16.05, 108.22], 6)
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
    const boundsPoints: L.LatLngTuple[] = []

    let heritagePoint: L.LatLngTuple | undefined
    if (hasHeritage) {
      heritagePoint = [heritageLat!, heritageLng!]
      boundsPoints.push(heritagePoint)

      const radius = Math.max(20, radiusMeters ?? 150)
      const ringColor = hasUser ? (inRadius ? '#2b5e49' : '#8e2538') : '#b28a47'
      const circle = L.circle(heritagePoint, {
        radius,
        color: ringColor,
        weight: 2,
        fillColor: ringColor,
        fillOpacity: 0.14,
        dashArray: hasUser && !inRadius ? '6 5' : undefined,
      }).addTo(group)

      const popupNode = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = heritageName
      const detail = document.createElement('div')
      detail.textContent = `Bán kính check-in: ${radius} m`
      popupNode.append(title, detail)

      L.marker(heritagePoint, {
        title: heritageName,
        alt: heritageName,
        icon: L.divIcon({
          className: '',
          html: makeMarkerEl('DS', '#56232c', '#f3d797'),
          iconSize: [30, 30],
          iconAnchor: [15, 15],
          popupAnchor: [0, -16],
        }),
      }).bindPopup(popupNode).addTo(group)

      const circleBounds = circle.getBounds()
      boundsPoints.push(
        [circleBounds.getNorthEast().lat, circleBounds.getNorthEast().lng],
        [circleBounds.getSouthWest().lat, circleBounds.getSouthWest().lng],
      )
    }

    if (hasUser) {
      const userPoint: L.LatLngTuple = [userLat!, userLng!]
      boundsPoints.push(userPoint)

      if (userAccuracy && userAccuracy > 0) {
        L.circle(userPoint, {
          radius: Math.min(userAccuracy, 1200),
          color: '#245dab',
          weight: 1.5,
          fillColor: '#245dab',
          fillOpacity: 0.12,
        }).addTo(group)
      }

      const userPopup = document.createElement('div')
      const heading = document.createElement('strong')
      heading.textContent = 'Vị trí GPS của bạn'
      const sub = document.createElement('div')
      sub.textContent = [
        userAccuracy ? `Sai số ~${Math.ceil(userAccuracy)} m` : '',
        distanceMeters != null ? `Cách di sản ${formatDistance(distanceMeters)}` : '',
      ].filter(Boolean).join(' · ')
      userPopup.append(heading, sub)

      L.marker(userPoint, {
        title: 'Vị trí GPS của bạn',
        alt: 'Vị trí GPS của bạn',
        zIndexOffset: 500,
        icon: L.divIcon({
          className: '',
          html: makeMarkerEl('•', '#245dab', '#ffffff'),
          iconSize: [22, 22],
          iconAnchor: [11, 11],
          popupAnchor: [0, -12],
        }),
      }).bindPopup(userPopup).addTo(group)

      if (heritagePoint) {
        L.polyline([userPoint, heritagePoint], {
          color: inRadius ? '#2b5e49' : '#8e2538',
          weight: 2.5,
          dashArray: '5 6',
        }).addTo(group)
      }
    }

    if (boundsPoints.length > 0) {
      instance.fitBounds(L.latLngBounds(boundsPoints), { padding: [28, 28], maxZoom: 17, animate: false })
    } else {
      instance.setView([16.05, 108.22], 6, { animate: false })
    }

    return () => { group.remove() }
  }, [heritageName, heritageLat, heritageLng, hasHeritage, radiusMeters, userLat, userLng, hasUser, userAccuracy, inRadius, distanceMeters])

  return (
    <div className="ci-confirm-map-wrap">
      <div className="ci-map-bar">
        <span className="ci-map-bar-label">Bản đồ xác thực bán kính</span>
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
      <div
        ref={host}
        className="ci-leaflet-canvas ci-confirm-canvas"
        aria-label={`Bản đồ bán kính check-in của ${heritageName}`}
      />
      <div className="ci-map-legend">
        <span><i className="ci-dot ci-dot-heritage" aria-hidden="true" /> Tâm di sản &amp; vùng bán kính</span>
        <span><i className="ci-dot ci-dot-user" aria-hidden="true" /> Vị trí GPS thiết bị</span>
      </div>
      {streetMap && tilesFailed && (
        <small className="ci-map-hint" role="status">
          Một số ô nền từ {source.name} chưa tải được. Vòng bán kính và tọa độ vẫn hiển thị chính xác.
        </small>
      )}
    </div>
  )
}
