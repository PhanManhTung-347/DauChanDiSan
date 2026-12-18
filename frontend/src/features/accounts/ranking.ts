export type Score = { hang: number; diem: number; soBai: number }
export type Leader = Score & {
  nguoiDungId: number; hoTen: string; anhDaiDienPath?: string
  soDiSan: number; soDongGop: number; soTraiNghiem: number; giaTri: number
}
export type Ranking = { top: Leader[]; toi: Leader | null; conThieu: number | null; mau?: Leader[] }

export const levels = [
  { points: 0, title: 'Người mới khám phá' },
  { points: 100, title: 'Người lữ hành' },
  { points: 300, title: 'Nhà khám phá di sản' },
  { points: 700, title: 'Nhà nghiên cứu di sản' },
  { points: 1500, title: 'Đại sứ di sản' },
]

export function level(points: number): string {
  return levels.reduce((title, tier) => points >= tier.points ? tier.title : title, levels[0].title)
}

export function nextLevel(points: number): number | null {
  return levels.find(tier => tier.points > points)?.points ?? null
}

export const categories = [
  { key: 'TONG_THE', label: 'Tổng thể', unit: 'điểm', explanation: 'Xếp theo tổng điểm di sản từ các hoạt động được ghi nhận trong kỳ.' },
  { key: 'KHAM_PHA', label: 'Khám phá', unit: 'di sản', explanation: 'Xếp theo số di sản khác nhau đã check-in trong kỳ.' },
  { key: 'KIEN_THUC', label: 'Kiến thức', unit: 'bài', explanation: 'Xếp theo số bài kiểm tra kiến thức di sản đã hoàn thành trong kỳ.' },
  { key: 'DONG_GOP', label: 'Đóng góp', unit: 'đóng góp', explanation: 'Xếp theo số đóng góp cho di sản được duyệt trong kỳ.' },
] as const
export const periods = [
  { key: 'TUAN', label: 'Tuần này' },
  { key: 'THANG', label: 'Tháng này' },
  { key: 'TAT_CA', label: 'Tất cả' },
] as const

export function rankingFilters(params: URLSearchParams) {
  const category = categories.find(item => item.key === params.get('loai')) ?? categories[0]
  const period = periods.find(item => item.key === params.get('ky')) ?? periods[2]
  return { category, period }
}
