export type CheckInTab = 'checkin' | 'history' | 'map'

export type CheckInItem = {
  checkInId: number
  hanhTrinhId?: number | null
  diSanId: number
  tenDiSan: string
  ngayDiaPhuong?: string | null
  thoiGianUtc: string
  khoangCachM: number
  ghiChu?: string | null
  anhPath?: string | null
  videoPath?: string | null
  slugDiSan?: string | null
  tinhThanh?: string | null
  loaiDiSan?: string | null
  anhBiaDiSan?: string | null
  tamViDo?: number
  tamKinhDo?: number
  banKinhApDungM?: number
}

export type CheckInReceipt = {
  checkInId: number
  diSanId: number
  thoiGianUtc: string
  ngayDiaPhuong?: string | null
  khoangCachM: number
  banKinhApDungM: number
}

export type CheckInSummary = {
  tongCheckIn: number
  soDiSanDaDen: number
  tongDiSanCongKhai: number
  soTinhThanhDaDen: number
  soCheckInCoAnh: number
  soCheckInHomNay: number
  daCheckInHomNayIds: number[]
  checkInHomNay?: { diSanId: number; checkInId: number }[]
  lanCuoiUtc?: string | null
}

export type CheckInMapPoint = {
  diSanId: number
  tenDiSan: string
  slugDiSan?: string | null
  tinhThanh: string
  loaiDiSan: string
  anhBiaDiSan?: string | null
  tamViDo: number
  tamKinhDo: number
  soLanCheckIn: number
  lanDauNgay?: string | null
  lanCuoiNgay?: string | null
  lanCuoiUtc: string
  checkInGanNhatId: number
  anhGanNhatPath?: string | null
  ghiChuGanNhat?: string | null
}

export type CheckInTrailItem = {
  checkInId: number
  diSanId: number
  tenDiSan: string
  slugDiSan?: string | null
  tinhThanh: string
  ngayDiaPhuong?: string | null
  thoiGianUtc: string
  khoangCachM: number
  banKinhApDungM: number
  ghiChu?: string | null
  anhPath?: string | null
  tamViDo: number
  tamKinhDo: number
}

export type CheckInFootprints = {
  tongDiSanDaDen: number
  tongCheckIn: number
  diemDaDen: CheckInMapPoint[]
  hanhTrinh: CheckInTrailItem[]
}

export type CheckInNearbyPlace = {
  diSanId: number
  slug: string
  ten: string
  tinhThanh: string
  loaiDiSan: string
  diaChi: string
  viDo: number
  kinhDo: number
  banKinhCheckInM: number
  saiSoGpsToiDaM: number
  anhBiaPath?: string | null
  khoangCachM: number
  trongBanKinh: boolean
  daCheckInHomNay: boolean
}

export type CheckInEligibility = {
  diSanId: number
  tenDiSan?: string | null
  congKhai: boolean
  khoangCachM?: number | null
  banKinhCheckInM?: number | null
  saiSoGpsToiDaM?: number | null
  saiSoGpsM: number
  trongBanKinh: boolean
  gpsDatChuan: boolean
  daCheckInHomNay: boolean
  hopLe: boolean
  lyDo?: string | null
  checkInHomNayId?: number | null
}

export type TileSource = {
  name: string
  url: string
  attribution: string
}

const OSM: TileSource = {
  name: 'OpenStreetMap',
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}

const STADIA: TileSource = {
  name: 'Stadia Maps',
  url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png',
  attribution: '&copy; <a href="https://stadiamaps.com/attribution/">Stadia Maps</a>'
    + ' &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' + OSM.attribution,
}

export function getMapTileSources(hostname: string): TileSource[] {
  const sources = ['localhost', '127.0.0.1', '[::1]'].includes(hostname) ? [STADIA, OSM] : [OSM]
  const url = import.meta.env.VITE_TRIP_MAP_TILE_URL?.trim()
  if (!url) return sources

  const custom = url.includes('stadiamaps.com/tiles/') ? STADIA
    : url.includes('tile.openstreetmap.org/') ? OSM
      : { name: 'nguồn đã cấu hình', attribution: import.meta.env.VITE_TRIP_MAP_TILE_ATTRIBUTION?.trim() ?? '' }
  return [{ ...custom, url }, ...sources.filter(source => source.url !== url)]
}

export function hasValidCoords(lat?: number | null, lng?: number | null): boolean {
  return typeof lat === 'number' && typeof lng === 'number'
    && Number.isFinite(lat) && Number.isFinite(lng)
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
}

export function hasPrivatePhoto(path?: string | null): path is string {
  return !!path && !path.startsWith('demo/')
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => deg * Math.PI / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function formatDistance(meters?: number | null): string {
  if (meters == null || !Number.isFinite(meters)) return '—'
  if (meters < 1000) return `${Math.round(meters).toLocaleString('vi-VN')} m`
  const km = meters / 1000
  return `${km.toLocaleString('vi-VN', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`
}

export function formatVnTime(isoUtc?: string | null): string {
  if (!isoUtc) return ''
  const date = new Date(isoUtc)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
