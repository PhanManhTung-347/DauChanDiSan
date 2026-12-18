export type Proposal = { diem: { ngay: number }[]; soNgay?: number; ngayKhoiHanh?: string | null }

export function proposalDates(proposal: Proposal, fallbackDate: string) {
  const lastStop = Math.max(1, ...proposal.diem.map(p => p.ngay))
  const days = Math.max(lastStop, proposal.soNgay ?? 1)
  return { start: proposal.ngayKhoiHanh ?? fallbackDate, days, lastStop }
}

export function parseProposal(value: string): Proposal | null {
  try {
    const plan = JSON.parse(value)
    if (!Array.isArray(plan?.diem) || !plan.diem.length || plan.diem.length > 300 ||
        !plan.diem.every((p: { ngay?: number }) => Number.isInteger(p?.ngay) && p.ngay! >= 1 && p.ngay! <= 90)) return null
    return { diem: plan.diem, soNgay: Number.isInteger(plan.soNgay) && plan.soNgay >= 1 && plan.soNgay <= 90 ? plan.soNgay : undefined,
      ngayKhoiHanh: typeof plan.ngayKhoiHanh === 'string' && addDays(plan.ngayKhoiHanh, 0) ? plan.ngayKhoiHanh : null }
  } catch { return null }
}

export function addDays(date: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000') || !Number.isInteger(days) || days < 0 || days >= 90) return ''
  const time = Date.parse(date)
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) return ''
  const end = new Date(time + days * 86400000).toISOString()
  return end.startsWith('+') ? '' : end.slice(0, 10)
}
