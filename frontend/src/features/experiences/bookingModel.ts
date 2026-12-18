export type SlotState = 'MO' | 'DONG' | 'HUY'
export type Slot = {
  lichTraiNghiemId: number; batDauUtc: string; ketThucUtc: string; sucChua: number; trangThai: SlotState
}
export type PublicSlot = Slot & { soChoCon: number | null }
export type Booking = {
  yeuCauId: number; traiNghiemId: number; lichTraiNghiemId: number; tenTraiNghiem: string; batDauUtc: string;
  soNguoi: number; trangThai: string; ghiChu?: string | null
}
export type MemberBooking = Booking & {
  donGiaDuKien: number | null
  taoLucUtc: string
  slugDanhGia?: string | null
  ketThucUtc?: string | null
  thoiLuongPhut?: number | null
  diaDiemTapTrung?: string | null
  tenDoiTac?: string | null
  dienThoaiDoiTac?: string | null
  tenDiSan?: string | null
  tenTinhThanh?: string | null
  slugTraiNghiem?: string | null
  anhBiaPath?: string | null
  slugDiSan?: string | null
  anhDiSanPath?: string | null
  xuLyLucUtc?: string | null
  soSaoDanhGia?: number | null
}
export type BookingCount = { trangThai: string; soLuong: number }
export type PartnerSlot = Slot & { soDaGiu: number; coYeuCauDangMo: boolean }
export type PartnerBooking = Booking & { hoTen: string; ketThucUtc: string; trangThaiLich: SlotState; sucChua: number; soChoCon: number }
export type BookingReceipt = Pick<Booking, 'yeuCauId' | 'soNguoi' | 'trangThai'> & { donGiaDuKien: number | null }

export const bookingStatusFilters = [
  ['', 'Tất cả'],
  ['CHO_XAC_NHAN', 'Chờ xác nhận'],
  ['DA_XAC_NHAN', 'Đã xác nhận'],
  ['DA_THAM_GIA', 'Đã tham gia'],
  ['TU_CHOI', 'Từ chối'],
  ['DA_HUY', 'Đã hủy'],
] as const

export type BookingStatusFilter = (typeof bookingStatusFilters)[number][0]

export const slotStates: Record<SlotState, string> = { MO: 'Đang mở', DONG: 'Đã đóng', HUY: 'Đã hủy' }
const zone = 'Asia/Ho_Chi_Minh'
const date = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
const shortDate = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, weekday: 'short', day: '2-digit', month: '2-digit' })
const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const instant = (utc: string) => new Date(/(?:z|[+-]\d\d:\d\d)$/i.test(utc) ? utc : utc + 'Z')
export const vnDayLabel = (day: string) => date.format(new Date(day + 'T12:00:00+07:00'))
export const vnDateTime = (utc: string) => `${date.format(instant(utc))} · ${clock.format(instant(utc))}`
export const vnTime = (utc: string) => clock.format(instant(utc))
export const vnShortDate = (utc: string) => shortDate.format(instant(utc))
// datetime-local has no timezone. All date picking, editing and grouping in this feature uses Vietnam time.
export const vnInput = (utc: string) => new Date(instant(utc).getTime() + 7 * 3600000).toISOString().slice(0, 16)
export const dayOf = (utc: string) => vnInput(utc).slice(0, 10)
export const timeRange = (s: Slot) => `${clock.format(instant(s.batDauUtc))} – ${dayOf(s.batDauUtc) === dayOf(s.ketThucUtc) ? clock.format(instant(s.ketThucUtc)) : vnDateTime(s.ketThucUtc)}`
export const bookable = (s: PublicSlot, now = Date.now()) => s.trangThai === 'MO' && instant(s.batDauUtc).getTime() > now && (s.soChoCon ?? 0) > 0
export const canMemberCancel = (b: Booking, now = Date.now()) => ['CHO_XAC_NHAN', 'DA_XAC_NHAN'].includes(b.trangThai) && instant(b.batDauUtc).getTime() > now

export function vnBookingTimeRange(batDauUtc: string, ketThucUtc?: string | null): string {
  if (!ketThucUtc) return vnDateTime(batDauUtc)
  if (dayOf(batDauUtc) === dayOf(ketThucUtc)) {
    return `${date.format(instant(batDauUtc))} · ${clock.format(instant(batDauUtc))} – ${clock.format(instant(ketThucUtc))}`
  }
  return `${vnDateTime(batDauUtc)} – ${vnDateTime(ketThucUtc)}`
}

export function formatDurationMinutes(minutes?: number | null): string | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return null
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} phút`
  if (m === 0) return `${h} giờ`
  return `${h} giờ ${m} phút`
}

export function summarizeBookingCounts(counts?: readonly BookingCount[]) {
  const byStatus: Record<string, number> = {}
  let total = 0
  if (!counts) return { total: undefined as number | undefined, active: undefined as number | undefined, attended: undefined as number | undefined, byStatus }
  for (const row of counts) {
    byStatus[row.trangThai] = (byStatus[row.trangThai] ?? 0) + row.soLuong
    total += row.soLuong
  }
  const active = (byStatus.CHO_XAC_NHAN ?? 0) + (byStatus.DA_XAC_NHAN ?? 0)
  const attended = byStatus.DA_THAM_GIA ?? 0
  return { total, active, attended, byStatus }
}

export function bookingTimingBadge(b: Pick<MemberBooking, 'trangThai' | 'batDauUtc' | 'ketThucUtc'>, now = Date.now()): string | null {
  if (b.trangThai === 'DA_THAM_GIA') return 'Đã hoàn thành'
  if (b.trangThai === 'DA_HUY') return 'Vé đã hủy'
  if (b.trangThai === 'TU_CHOI') return 'Không được nhận'
  const start = instant(b.batDauUtc).getTime()
  const end = b.ketThucUtc ? instant(b.ketThucUtc).getTime() : start
  if (start > now) {
    const diffHours = Math.ceil((start - now) / 3600000)
    if (diffHours <= 24) return `Còn khoảng ${diffHours} giờ`
    const diffDays = Math.ceil((start - now) / 86400000)
    return `Còn ${diffDays} ngày`
  }
  if (end > now) return 'Đang trong khung giờ'
  return 'Đã qua giờ bắt đầu'
}

const curatedHeritageCovers: Record<string, string> = {
  'chua-thien-mu': '/images/di-san/thien-mu.webp',
  'pho-co-hoi-an': '/images/di-san/hoi-an.webp',
  'thanh-dia-my-son': '/images/di-san/my-son.webp',
  'dai-noi-hue': '/images/di-san/hue.webp',
  'hoang-thanh-thang-long': '/images/di-san/thang-long.webp',
  'lang-gom-thanh-ha': '/images/di-san/thanh-ha.webp',
  'lang-gom-bat-trang': '/images/di-san/bat-trang.webp',
}

function usableMediaPath(path?: string | null): path is string {
  return !!path && !path.startsWith('demo/')
}

function toMediaSrc(path: string): string {
  return path.startsWith('/images/') ? path : '/api/media?path=' + encodeURIComponent(path)
}

export function resolveBookingCover(
  b: Pick<MemberBooking, 'anhBiaPath' | 'anhDiSanPath' | 'slugDiSan'>,
  experienceIllustrationSrc?: string | null,
): string | null {
  if (usableMediaPath(b.anhBiaPath)) return toMediaSrc(b.anhBiaPath)
  if (usableMediaPath(experienceIllustrationSrc)) return toMediaSrc(experienceIllustrationSrc)
  if (usableMediaPath(b.anhDiSanPath)) return toMediaSrc(b.anhDiSanPath)
  if (b.slugDiSan && curatedHeritageCovers[b.slugDiSan]) {
    return curatedHeritageCovers[b.slugDiSan]
  }
  return null
}

export function hasNextBookingPage(
  page: number,
  receivedCount: number | undefined,
  totalForFilter: number | undefined,
  pageSize = 30,
): boolean {
  if (page >= 5000 || receivedCount !== pageSize) return false
  if (totalForFilter !== undefined) return page * pageSize < totalForFilter
  return true
}
