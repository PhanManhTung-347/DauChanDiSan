import type { ContributionCount } from '../discovery/contributionStatus'

export const periods = [7, 30, 90] as const
export type Period = typeof periods[number]
export type DayCount = { ngay: string; soLuong: number }
export type NamedCount = { ten: string; soLuong: number }
export type Report = {
  totals: { taiKhoan: number; diSan: number; doiTac: number; luotHoi: number; daLuu: number; choDuyet: number }
  daily: DayCount[]; visits: NamedCount[]; bookings: NamedCount[]
}

const DAY = 86_400_000
const midnight = (day: string) => Date.parse(`${day}T00:00:00Z`)
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

// The controller accepts inclusive DateOnly bounds. Work on calendar days, not browser-local instants.
export function reportRange(den: string, period: Period) {
  return { tu: isoDay(midnight(den) - (period - 1) * DAY), den }
}

export type ReportRange = { tu: string; den: string }

const isReportDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= '2000-01-01' && day < '9999-01-01' && Number.isFinite(midnight(day)) && isoDay(midnight(day)) === day

// Mirrors the existing DateOnly API contract (1–366 inclusive Vietnam calendar days).
export function rangeError({ tu, den }: ReportRange): string {
  if (!isReportDay(tu) || !isReportDay(den)) return 'Chọn đầy đủ ngày hợp lệ từ năm 2000 đến năm 9998.'
  if (tu > den) return 'Ngày kết thúc không được trước ngày bắt đầu.'
  if (midnight(den) - midnight(tu) > 365 * DAY) return 'Khoảng báo cáo tối đa 366 ngày.'
  return ''
}

export function previousRange(range: ReportRange): ReportRange | undefined {
  if (rangeError(range)) return undefined
  const length = midnight(range.den) - midnight(range.tu) + DAY
  const previous = { tu: isoDay(midnight(range.tu) - length), den: isoDay(midnight(range.tu) - DAY) }
  return rangeError(previous) ? undefined : previous
}

export function displayDay(iso: string, year = false) {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}${year ? `/${y}` : ''}`
}

export const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

// A successful GROUP BY excludes zero-activity dates. Missing/invalid payloads are not empty series.
export function dailySeries(rows: DayCount[] | undefined, { tu, den }: { tu: string; den: string }): DayCount[] | undefined {
  if (!Array.isArray(rows)) return undefined
  const byDay = new Map<string, number>()
  for (const row of rows) {
    if (!row || !isCount(row.soLuong) || typeof row.ngay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.ngay) ||
        row.ngay < tu || row.ngay > den || byDay.has(row.ngay) || !Number.isFinite(midnight(row.ngay)) ||
        isoDay(midnight(row.ngay)) !== row.ngay) return undefined
    byDay.set(row.ngay, row.soLuong)
  }
  return Array.from({ length: 1 + (midnight(den) - midnight(tu)) / DAY }, (_, i) => {
    const ngay = isoDay(midnight(tu) + i * DAY)
    return { ngay, soLuong: byDay.get(ngay) ?? 0 }
  })
}

export function validRows(rows?: NamedCount[]): rows is NamedCount[] {
  return Array.isArray(rows) && rows.every(row => row && typeof row.ten === 'string' && row.ten.trim() && isCount(row.soLuong))
}

// The count API groups all submissions by state and omits empty groups; only then is absence a real zero.
export function contributionSnapshot(rows?: ContributionCount[]): Map<string, number> | undefined {
  if (!Array.isArray(rows) || !rows.every(row => row && isCount(row.soLuong) && typeof row.trangThai === 'string' && row.trangThai)) return undefined
  const snapshot = new Map(rows.map(row => [row.trangThai, row.soLuong]))
  return snapshot.size === rows.length ? snapshot : undefined
}

export function axisTicks(max: number): number[] {
  const raw = Math.max(1, max / 3)
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 5, 10].find(n => n * magnitude >= raw) ?? 10) * magnitude
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step)
}
