import { qs } from '../../shared/api'

export type TripStop = {
  diemHanhTrinhId: number
  ten: string
  diSanId?: number | null
  ngayDuKien: string
  slug?: string
  anhBiaPath?: string | null
  checkInId?: number | null
}

export type TripContext = {
  hanhTrinh: { tieuDe: string; phienBan: string; trangThai: string }
  diem: TripStop[]
}

export function positiveId(value: string | null) {
  return value && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : undefined
}

export function tripUrl(hanhTrinhId?: number | null) {
  return '/hanh-trinh' + qs({ hanhTrinhId })
}

export function journalUrl(hanhTrinhId?: number | null, diemHanhTrinhId?: number | null, checkInId?: number | null) {
  return '/so-tay' + qs({ hanhTrinhId, diemHanhTrinhId, checkInId })
}
