import { addDays } from './proposal'
import type { Page, Trip } from '../../shared/types'
import type { TripMapCheckIn } from './TripMap'

export type StopKind = 'DI_SAN' | 'TRAI_NGHIEM' | 'LUU_TRU' | 'AN_UONG'
export type LookupKind = StopKind | 'DICH_VU'
export type TripStatus = 'LEN_KE_HOACH' | 'DANG_DI' | 'HOAN_THANH' | 'DA_HUY'
export type StopProgress = 'CHUA_DEN' | 'DA_DI' | 'BO_QUA' | 'XAC_THUC'
export type VisualStopProgress = StopProgress | 'TIEP_THEO'

export type StopOption = {
  id: number
  loai: StopKind
  ten: string
  diaChi?: string | null
  viDo?: number | null
  kinhDo?: number | null
  giaVnd?: number | null
  donViTinh?: string | null
  laDuLieuDemo?: boolean
  anhBiaPath?: string | null
  slug?: string | null
  tinhThanh?: string | null
}

export type Stop = {
  key: string
  diemHanhTrinhId?: number
  ngay: number
  option: StopOption
  gio: string
  ghiChu: string
  soLuong: number
}

export type SavedPoint = {
  diemHanhTrinhId: number
  trangThaiDiem?: StopProgress
  checkInId?: number | null
  ghiNhanLucUtc?: string | null
  yeuCauId?: number | null
  trangThaiVe?: string | null
  diSanId?: number | null
  traiNghiemId?: number | null
  dichVuId?: number | null
  loai?: StopKind
  ngayDuKien: string
  thuTu: number
  ten?: string | null
  diaChi?: string | null
  gioDuKien?: string | null
  ghiChu?: string | null
  viDo?: number | null
  kinhDo?: number | null
  donGiaVnd?: number | null
  donViTinhGia?: string | null
  soLuongTinhGia?: number | null
  laDuLieuDemo?: boolean
  anhBiaPath?: string | null
  slug?: string | null
  tinhThanh?: string | null
}

export type TripSummary = Trip & {
  soDiem?: number
  soDaDi?: number
  soBoQua?: number
  soXacThuc?: number
  diemTiepTheo?: string | null
  tamTinhVnd?: number
  soDiemChuaCoGia?: number
  soCheckIn?: number
  soNhatKy?: number
  anhGoiYPath?: string | null
  slugGoiY?: string | null
  diemDauTien?: string | null
}

export type StatusCounts = {
  tatCa: number
  lenKeHoach: number
  dangDi: number
  hoanThanh: number
  daHuy: number
}

export type TripListResponse = Page<TripSummary> & {
  demTrangThai?: StatusCounts
}

export type TripDetail = {
  hanhTrinh: Trip
  diem: SavedPoint[]
  checkInIds?: number[]
}

export type TripCheckIn = TripMapCheckIn & {
  diSanId: number
  ghiChu?: string | null
}

export type Journal = {
  nhatKyId: number
  diemHanhTrinhId?: number | null
  checkInId?: number | null
  tieuDe: string
  ngayGhi: string
  noiDung?: string | null
  anhBiaPath?: string | null
}

export type ThemKey = {
  raw: string
  loai: LookupKind
  id: number
}

export type BudgetSummary = {
  total: number
  pricedCount: number
  unpricedCount: number
  stopCount: number
}

export type SavePointPayload = {
  diemHanhTrinhId?: number | null
  ngay: number
  thuTu: number
  diSanId: number | null
  traiNghiemId: number | null
  dichVuId: number | null
  gio: string | null
  ghiChu: string | null
  donGiaVnd: number | null
  soLuongTinhGia: number | null
  donViTinhGia: string | null
}

export const STOP_UNITS: Record<string, string> = {
  NGUOI_LUOT: 'người/lượt',
  PHONG_DEM: 'phòng/đêm',
  NGUOI_BUA: 'người/bữa',
}

export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  LEN_KE_HOACH: 'Đang lên kế hoạch',
  DANG_DI: 'Đang đi',
  HOAN_THANH: 'Hoàn thành',
  DA_HUY: 'Đã hủy',
}

export const STOP_KIND_LABELS: Record<StopKind, string> = {
  DI_SAN: 'Di sản',
  TRAI_NGHIEM: 'Trải nghiệm',
  LUU_TRU: 'Lưu trú',
  AN_UONG: 'Ăn uống',
}

export function dateDistance(first: string, second: string): number {
  if (!first || !second) return 0
  const a = Date.parse(first.slice(0, 10) + 'T00:00:00Z')
  const b = Date.parse(second.slice(0, 10) + 'T00:00:00Z')
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return Math.round((b - a) / 86400000)
}

export function tripDuration(start: string, end: string): number {
  return Math.max(1, Math.min(90, dateDistance(start, end) + 1))
}

export function formatShortDate(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return ''
  const [, month, day] = iso.slice(0, 10).split('-')
  return `${day}/${month}`
}

export function optionIdentity(loai: StopKind, id: number): string {
  return `${loai}:${id}`
}

export function newStop(option: StopOption, ngay: number, key?: string): Stop {
  const id = key ?? (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `stop-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`)
  return {
    key: id,
    ngay,
    option,
    gio: '',
    ghiChu: '',
    soLuong: 1,
  }
}

export function savedStop(point: SavedPoint, start: string): Stop[] {
  const id = point.diSanId ?? point.traiNghiemId ?? point.dichVuId
  if (id == null) return []
  const loai: StopKind = point.loai ?? (
    point.diSanId ? 'DI_SAN'
      : point.traiNghiemId ? 'TRAI_NGHIEM'
        : 'LUU_TRU'
  )
  return [{
    key: String(point.diemHanhTrinhId),
    diemHanhTrinhId: point.diemHanhTrinhId,
    ngay: Math.max(1, dateDistance(start, point.ngayDuKien) + 1),
    option: {
      id,
      loai,
      ten: point.ten ?? 'Điểm đến đã lưu',
      diaChi: point.diaChi,
      viDo: point.viDo,
      kinhDo: point.kinhDo,
      giaVnd: point.donGiaVnd,
      donViTinh: point.donViTinhGia,
      laDuLieuDemo: point.laDuLieuDemo,
      anhBiaPath: point.anhBiaPath,
      slug: point.slug,
      tinhThanh: point.tinhThanh,
    },
    gio: point.gioDuKien?.slice(0, 8) ?? '',
    ghiChu: point.ghiChu ?? '',
    soLuong: point.soLuongTinhGia ?? 1,
  }]
}

export function stopsForDay(stops: readonly Stop[], day: number): Stop[] {
  return stops.filter(stop => stop.ngay === day)
}

export function reorderDayStops(stops: readonly Stop[], day: number, fromIndex: number, toIndex: number): Stop[] {
  const dayStops = stops.filter(stop => stop.ngay === day)
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= dayStops.length || toIndex >= dayStops.length) {
    return [...stops]
  }
  const reordered = [...dayStops]
  const [moved] = reordered.splice(fromIndex, 1)
  reordered.splice(toIndex, 0, moved)

  let cursor = 0
  return stops.map(stop => stop.ngay === day ? reordered[cursor++] : stop)
}

export function moveStopByOffset(stops: readonly Stop[], key: string, delta: -1 | 1): Stop[] {
  const target = stops.find(stop => stop.key === key)
  if (!target) return [...stops]
  const dayStops = stops.filter(stop => stop.ngay === target.ngay)
  const index = dayStops.findIndex(stop => stop.key === key)
  if (index === -1) return [...stops]
  return reorderDayStops(stops, target.ngay, index, index + delta)
}

export function moveStopToDay(stops: readonly Stop[], key: string, targetDay: number): Stop[] {
  const target = stops.find(stop => stop.key === key)
  if (!target || target.ngay === targetDay) return [...stops]
  const remaining = stops.filter(stop => stop.key !== key)
  return [...remaining, { ...target, ngay: targetDay }]
}

export function normalizeStopOrder(stops: readonly Stop[], duration: number): Stop[] {
  const result: Stop[] = []
  for (let d = 1; d <= duration; d++) {
    for (const stop of stops) {
      if (stop.ngay === d) result.push(stop)
    }
  }
  for (const stop of stops) {
    if (stop.ngay < 1 || stop.ngay > duration) result.push(stop)
  }
  return result
}

export function buildSavePoints(stops: readonly Stop[], start: string, end: string): SavePointPayload[] {
  const days = dateDistance(start, end) + 1
  if (!Number.isInteger(days) || days < 1 || days > 90) {
    throw new Error('Hành trình phải từ 1 đến 90 ngày.')
  }
  if (!addDays(start, days - 1)) {
    throw new Error('Ngày bắt đầu hoặc ngày kết thúc chưa hợp lệ.')
  }
  if (stops.some(stop => !Number.isInteger(stop.ngay) || stop.ngay < 1 || stop.ngay > days)) {
    throw new Error('Có điểm nằm ngoài khoảng ngày của chuyến đi.')
  }
  if (stops.length > 300) {
    throw new Error('Chuyến đi không vượt quá 300 điểm.')
  }
  if (stops.some(stop => stop.option.giaVnd != null && (!Number.isInteger(stop.soLuong) || stop.soLuong < 1 || stop.soLuong > 10000))) {
    throw new Error('Số lượng của từng điểm có giá phải từ 1 đến 10.000.')
  }

  const ordered = normalizeStopOrder(stops, days)
  const dayCounters = new Map<number, number>()
  return ordered.map(({ diemHanhTrinhId, ngay, option, gio, ghiChu, soLuong }) => {
    const thuTu = (dayCounters.get(ngay) ?? 0) + 1
    dayCounters.set(ngay, thuTu)
    if (thuTu > 100) {
      throw new Error(`Ngày ${ngay} không vượt quá 100 điểm.`)
    }
    const priced = option.giaVnd != null && !!option.donViTinh
    const cleanTime = gio.trim()
    return {
      ...(diemHanhTrinhId != null ? { diemHanhTrinhId } : {}),
      ngay,
      thuTu,
      diSanId: option.loai === 'DI_SAN' ? option.id : null,
      traiNghiemId: option.loai === 'TRAI_NGHIEM' ? option.id : null,
      dichVuId: option.loai === 'LUU_TRU' || option.loai === 'AN_UONG' ? option.id : null,
      gio: cleanTime ? (cleanTime.length === 5 ? cleanTime + ':00' : cleanTime) : null,
      ghiChu: ghiChu.trim() || null,
      donGiaVnd: priced ? option.giaVnd! : null,
      soLuongTinhGia: priced ? soLuong : null,
      donViTinhGia: priced ? option.donViTinh! : null,
    }
  })
}

export function calcBudget(stops: readonly Stop[], day?: number): BudgetSummary {
  const scoped = day == null ? stops : stops.filter(stop => stop.ngay === day)
  let total = 0
  let pricedCount = 0
  let unpricedCount = 0
  for (const stop of scoped) {
    if (stop.option.giaVnd == null) {
      unpricedCount++
    } else {
      pricedCount++
      const qty = Number.isFinite(stop.soLuong) && stop.soLuong > 0 ? stop.soLuong : 0
      total += stop.option.giaVnd * qty
    }
  }
  return { total, pricedCount, unpricedCount, stopCount: scoped.length }
}

export function formatBudget(summary: BudgetSummary): string {
  if (summary.stopCount === 0) return '0 đ'
  if (summary.pricedCount === 0) return 'Chưa có giá'
  if (summary.total === 0) return 'Miễn phí'
  return summary.total.toLocaleString('vi-VN') + ' đ'
}

const VALID_THEM_KINDS = new Set<LookupKind>(['DI_SAN', 'TRAI_NGHIEM', 'LUU_TRU', 'AN_UONG', 'DICH_VU'])
const MAX_THEM_ITEMS = 30

export function parseThemParam(raw: string | null): { items: ThemKey[]; invalidCount: number; truncated: boolean } {
  if (!raw || !raw.trim()) return { items: [], invalidCount: 0, truncated: false }
  const seen = new Set<string>()
  const items: ThemKey[] = []
  let invalidCount = 0
  let truncated = false

  for (const part of raw.split(',')) {
    const token = part.trim()
    if (!token) continue
    const match = /^([A-Z_]+):(\d+)$/i.exec(token)
    if (!match) {
      invalidCount++
      continue
    }
    const loai = match[1].toUpperCase() as LookupKind
    const id = Number(match[2])
    if (!VALID_THEM_KINDS.has(loai) || !Number.isInteger(id) || id <= 0 || id > 2147483647) {
      invalidCount++
      continue
    }
    const dedupe = `${loai}:${id}`
    if (seen.has(dedupe)) continue
    if (items.length >= MAX_THEM_ITEMS) {
      truncated = true
      continue
    }
    seen.add(dedupe)
    items.push({ raw: token, loai, id })
  }
  return { items, invalidCount, truncated }
}

export function parseDayParam(raw: string | null, fallback = 1): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback
  const value = Number(raw.trim())
  if (!Number.isInteger(value) || value < 1 || value > 90) return fallback
  return value
}

export function matchesOptionForKey(option: StopOption, key: ThemKey): boolean {
  if (option.id !== key.id) return false
  if (key.loai === 'DICH_VU') return option.loai === 'LUU_TRU' || option.loai === 'AN_UONG'
  return option.loai === key.loai
}

export type ProgressSummary = {
  total: number
  done: number
  verified: number
  manual: number
  skipped: number
  remaining: number
  percent: number
  nextStopId: number | null
}

export const STOP_PROGRESS_LABELS: Record<VisualStopProgress, string> = {
  CHUA_DEN: 'Chưa đến',
  TIEP_THEO: 'Điểm đến tiếp theo',
  DA_DI: 'Đã đi',
  XAC_THUC: 'Đã xác thực',
  BO_QUA: 'Đã bỏ qua',
}

export const BOOKING_STATUS_LABELS: Record<string, string> = {
  CHO_XAC_NHAN: 'Chờ xác nhận',
  DA_XAC_NHAN: 'Đã xác nhận',
  DA_THAM_GIA: 'Đã tham gia',
  DA_HUY: 'Đã hủy',
  TU_CHOI: 'Từ chối',
}

export function pointKind(point: Pick<SavedPoint, 'loai' | 'diSanId' | 'traiNghiemId' | 'dichVuId'>): StopKind {
  if (point.loai) return point.loai
  if (point.diSanId != null) return 'DI_SAN'
  if (point.traiNghiemId != null) return 'TRAI_NGHIEM'
  return 'LUU_TRU'
}

export function stopManualActionLabel(kind: StopKind): string {
  switch (kind) {
    case 'DI_SAN': return 'Đánh dấu đã đi'
    case 'TRAI_NGHIEM': return 'Đã tham gia'
    case 'LUU_TRU': return 'Đã lưu trú'
    case 'AN_UONG': return 'Đã ghé'
  }
}

export function stopDetailPath(kind: StopKind, slug?: string | null): string | null {
  if (!slug) return null
  if (kind === 'DI_SAN') return '/di-san/' + slug
  if (kind === 'TRAI_NGHIEM') return '/trai-nghiem/' + slug
  return '/luu-tru-an-uong/' + slug
}

export function stopDirectionsUrl(viDo?: number | null, kinhDo?: number | null): string | null {
  if (viDo == null || kinhDo == null) return null
  return `https://www.google.com/maps/dir/?api=1&destination=${viDo},${kinhDo}`
}

export function orderSavedPoints(points: readonly SavedPoint[]): SavedPoint[] {
  return [...points].sort((a, b) =>
    a.ngayDuKien.localeCompare(b.ngayDuKien)
    || a.thuTu - b.thuTu
    || a.diemHanhTrinhId - b.diemHanhTrinhId)
}

export function effectiveStopProgress(point: Pick<SavedPoint, 'trangThaiDiem' | 'checkInId' | 'trangThaiVe'>): StopProgress {
  if (point.trangThaiDiem === 'XAC_THUC' || point.trangThaiVe === 'DA_THAM_GIA') return 'XAC_THUC'
  if (point.trangThaiDiem === 'DA_DI' || point.trangThaiDiem === 'BO_QUA') return point.trangThaiDiem
  if (point.checkInId != null) return 'XAC_THUC'
  return 'CHUA_DEN'
}

export function summarizeProgress(points: readonly SavedPoint[]): ProgressSummary {
  const ordered = orderSavedPoints(points)
  let verified = 0
  let manual = 0
  let skipped = 0
  let nextStopId: number | null = null
  for (const point of ordered) {
    const state = effectiveStopProgress(point)
    if (state === 'XAC_THUC') verified++
    else if (state === 'DA_DI') manual++
    else if (state === 'BO_QUA') skipped++
    else if (nextStopId == null) nextStopId = point.diemHanhTrinhId
  }
  const total = ordered.length
  const done = verified + manual
  const remaining = Math.max(0, total - done - skipped)
  const percent = total > 0 ? Math.round((done / total) * 100) : 0
  return { total, done, verified, manual, skipped, remaining, percent, nextStopId }
}

export function visualStopProgress(point: SavedPoint, nextStopId: number | null): VisualStopProgress {
  const state = effectiveStopProgress(point)
  if (state === 'CHUA_DEN' && nextStopId != null && point.diemHanhTrinhId === nextStopId) return 'TIEP_THEO'
  return state
}

export function currentTripDay(start: string, end: string, todayIso: string): number {
  const duration = tripDuration(start, end)
  const offset = dateDistance(start, todayIso) + 1
  return Math.max(1, Math.min(duration, offset))
}

export function buildDuplicateDraft(detail: TripDetail, todayIso: string): {
  tieuDe: string
  moTa: string
  ngayBatDau: string
  ngayKetThuc: string
  diem: SavePointPayload[]
} {
  const source = detail.hanhTrinh
  const duration = tripDuration(source.ngayBatDau, source.ngayKetThuc)
  const start = todayIso
  const end = addDays(start, duration - 1) || start
  const stops = orderSavedPoints(detail.diem)
    .flatMap(point => savedStop(point, source.ngayBatDau))
    .map(stop => ({ ...stop, diemHanhTrinhId: undefined, ngay: Math.min(duration, Math.max(1, stop.ngay)) }))
  const suffix = ' (lên kế hoạch lại)'
  const baseTitle = source.tieuDe.trim() || 'Hành trình'
  const tieuDe = baseTitle.length + suffix.length <= 160
    ? baseTitle + suffix
    : baseTitle.slice(0, 160 - suffix.length).trimEnd() + suffix
  return {
    tieuDe,
    moTa: (source.moTa ?? '').trim(),
    ngayBatDau: start,
    ngayKetThuc: end,
    diem: buildSavePoints(stops, start, end),
  }
}

export function draftSnapshot(
  meta: { title: string; status: string; start: string; end: string; desc: string },
  stops: readonly Stop[],
): string {
  return JSON.stringify({
    title: meta.title.trim(),
    status: meta.status,
    start: meta.start,
    end: meta.end,
    desc: meta.desc.trim(),
    stops: stops.map(stop => ({
      ngay: stop.ngay,
      loai: stop.option.loai,
      id: stop.option.id,
      gio: stop.gio.trim(),
      ghiChu: stop.ghiChu.trim(),
      soLuong: stop.soLuong,
    })),
  })
}
