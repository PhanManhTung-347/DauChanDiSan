import L from 'leaflet'
import '@vietmap/vietmap-gl-js/dist/vietmap-gl.css'
import '@vietmap/vietmap-gl-leaflet'

const VALID_STYLES = new Set(['tm', 'lm', 'dm', 'hm'])

export const VIETMAP_ATTRIBUTION = '&copy; <a href="https://maps.vietmap.vn/" target="_blank" rel="noopener noreferrer">VIETMAP</a>'

export const LEAFLET_VIETMAP_MAP_OPTIONS: Pick<
  L.MapOptions,
  'scrollWheelZoom' | 'maxZoom' | 'minZoom' | 'maxBounds' | 'maxBoundsViscosity'
> = {
  scrollWheelZoom: false,
  maxZoom: 19,
  minZoom: 1,
  maxBounds: [[85, -Infinity], [-85, Infinity]],
  maxBoundsViscosity: 1,
}

export function vietmapTilemapKey(): string {
  return import.meta.env.VITE_VIETMAP_TILEMAP_KEY?.trim() ?? ''
}

export function hasVietmapKey(): boolean {
  return vietmapTilemapKey().length > 0
}

export function vietmapStyleUrl(): string | undefined {
  const key = vietmapTilemapKey()
  if (!key) return undefined
  const configured = import.meta.env.VITE_VIETMAP_STYLE?.trim().toLowerCase() ?? 'tm'
  const styleId = VALID_STYLES.has(configured) ? configured : 'tm'
  return `https://maps.vietmap.vn/maps/styles/${styleId}/style.json?apikey=${encodeURIComponent(key)}`
}

export function vietmapLiveUrl(lat?: number | null, lng?: number | null, zoom = 16): string {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return 'https://tools.vietmap.vn/live/'
  }
  return `https://tools.vietmap.vn/live/?cp=${encodeURIComponent(`${lat},${lng}`)}&z=${zoom}`
}

export function vietmapFailureHint(fallbackText: string): string {
  if (!hasVietmapKey()) {
    return `Chưa cấu hình khóa bản đồ nền VIETMAP. ${fallbackText}`
  }
  return `Một số dữ liệu nền từ VIETMAP chưa tải được. ${fallbackText}`
}

type InternalVietmapLayer = L.VietmapGL & {
  _map?: L.Map | null
  _glMap?: (ReturnType<L.VietmapGL['getVietmapMap']> & { _actualCanvas?: HTMLElement }) | null
  _resizeContainer?: () => void
  _zoomEnd?: () => void
  _transitionEnd?: () => void
}

export function attachVietmapBaseLayer(
  instance: L.Map,
  onStatus: (failed: boolean) => void,
): () => void {
  const style = vietmapStyleUrl()
  if (!style) {
    onStatus(true)
    return () => {}
  }

  let disposed = false
  let layer: InternalVietmapLayer | undefined

  try {
    layer = L.vietmapGL({
      style,
      interactive: false,
      attributionControl: { customAttribution: VIETMAP_ATTRIBUTION },
    }) as InternalVietmapLayer

    // Guard requestAnimationFrame resize/zoom callbacks against React StrictMode unmount races.
    layer._transitionEnd = function guardedTransitionEnd(this: InternalVietmapLayer) {
      L.Util.requestAnimFrame(() => {
        if (disposed || !this._map || !this._glMap) return
        const size = this._map.getSize()
        if (size.x <= 0 || size.y <= 0) return
        const zoom = this._map.getZoom()
        const center = this._map.getCenter()
        const offset = this._map.latLngToContainerPoint(this._map.getBounds().getNorthWest())
        this._resizeContainer?.()
        if (this._glMap._actualCanvas) {
          L.DomUtil.setTransform(this._glMap._actualCanvas, offset, 1)
        }
        this._glMap.once('moveend', () => {
          if (disposed || !this._map || !this._glMap) return
          this._zoomEnd?.()
        })
        this._glMap.jumpTo({ center, zoom: zoom - 1 })
      })
    }

    layer.addTo(instance)
    const glMap = layer.getVietmapMap()
    glMap.on('load', () => {
      if (!disposed) onStatus(false)
    })
    glMap.on('error', () => {
      if (!disposed) onStatus(true)
    })
  } catch {
    onStatus(true)
  }

  return () => {
    disposed = true
    try {
      layer?.remove()
    } catch {
      // Ignore cleanup race if container was already detached.
    }
  }
}
