export type SlotState = 'MO' | 'DONG' | 'HUY'
export type Slot = {
  lichTraiNghiemId: number; batDauUtc: string; ketThucUtc: string; sucChua: number; trangThai: SlotState
}
export type PublicSlot = Slot & { soChoCon: number | null }
export type Booking = {
  yeuCauId: number; traiNghiemId: number; lichTraiNghiemId: number; tenTraiNghiem: string; batDauUtc: string;
  soNguoi: number; trangThai: string; ghiChu?: string | null
}
export type MemberBooking = Booking & { donGiaDuKien: number | null; taoLucUtc: string; slugDanhGia?: string | null }
export type PartnerSlot = Slot & { soDaGiu: number; coYeuCauDangMo: boolean }
export type PartnerBooking = Booking & { hoTen: string; ketThucUtc: string; trangThaiLich: SlotState; sucChua: number; soChoCon: number }
export type BookingReceipt = Pick<Booking, 'yeuCauId' | 'soNguoi' | 'trangThai'> & { donGiaDuKien: number | null }

export const slotStates: Record<SlotState, string> = { MO: 'Đang mở', DONG: 'Đã đóng', HUY: 'Đã hủy' }
const zone = 'Asia/Ho_Chi_Minh'
const date = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })
const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const instant = (utc: string) => new Date(/(?:z|[+-]\d\d:\d\d)$/i.test(utc) ? utc : utc + 'Z')
export const vnDayLabel = (day: string) => date.format(new Date(day + 'T12:00:00+07:00'))
export const vnDateTime = (utc: string) => `${date.format(instant(utc))} · ${clock.format(instant(utc))}`
// datetime-local has no timezone. All date picking, editing and grouping in this feature uses Vietnam time.
export const vnInput = (utc: string) => new Date(instant(utc).getTime() + 7 * 3600000).toISOString().slice(0, 16)
export const dayOf = (utc: string) => vnInput(utc).slice(0, 10)
export const timeRange = (s: Slot) => `${clock.format(instant(s.batDauUtc))} – ${dayOf(s.batDauUtc) === dayOf(s.ketThucUtc) ? clock.format(instant(s.ketThucUtc)) : vnDateTime(s.ketThucUtc)}`
export const bookable = (s: PublicSlot, now = Date.now()) => s.trangThai === 'MO' && instant(s.batDauUtc).getTime() > now && (s.soChoCon ?? 0) > 0
export const canMemberCancel = (b: Booking, now = Date.now()) => ['CHO_XAC_NHAN', 'DA_XAC_NHAN'].includes(b.trangThai) && instant(b.batDauUtc).getTime() > now
