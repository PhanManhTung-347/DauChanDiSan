import { BookOpen, Compass, Map, MapPin, NotebookPen, PencilLine } from 'lucide-react'
import { qs } from '../../shared/api'
import type { Challenge, Community } from './community'

export const categories = {
  CHECK_IN: { label: 'Check-in', icon: MapPin, unit: 'di sản' },
  KIEN_THUC: { label: 'Kiến thức', icon: BookOpen, unit: 'bài kiểm tra' },
  TRAI_NGHIEM: { label: 'Trải nghiệm', icon: Compass, unit: 'trải nghiệm' },
  TINH_THANH: { label: 'Tỉnh thành', icon: Map, unit: 'tỉnh thành' },
  NHAT_KY: { label: 'Nhật ký', icon: NotebookPen, unit: 'trang nhật ký' },
  DONG_GOP: { label: 'Đóng góp', icon: PencilLine, unit: 'đóng góp' },
}
export const categoryKeys = Object.keys(categories) as Challenge['loai'][]
export type Filter = Challenge['loai'] | 'all'
export const challengeUrl = (c: Challenge) => `/nhiem-vu?thuThachId=${c.thuThachId}`

// Specific destinations take precedence over broader matches in the same province.
export function tripSuggestions({ hanhTrinh: trip, thuThach }: Community) {
  if (!trip) return []
  const relevance = (c: Challenge) => {
    if (c.hoanThanhLucUtc) return 0
    if (c.traiNghiemId != null) return trip.traiNghiemIds.includes(c.traiNghiemId) ? 4 : 0
    if (c.diSanId != null) return trip.diSanIds.includes(c.diSanId) ? 4 : 0
    if (c.tinhThanhId != null && !trip.tinhThanhIds.includes(c.tinhThanhId)) return 0
    if (c.loaiDiSanId != null && !trip.loaiDiSanIds.includes(c.loaiDiSanId)) return 0
    if (c.tinhThanhId != null || c.loaiDiSanId != null) return 3
    if (c.loai === 'NHAT_KY') return trip.diSanIds.length ? 2 : 0
    if (c.loai === 'TRAI_NGHIEM') return trip.traiNghiemIds.length ? 2 : 0
    if (c.loai === 'TINH_THANH') return trip.tinhThanhIds.length ? 1 : 0
    return trip.diSanIds.length ? 1 : 0
  }
  return thuThach.filter(relevance).sort((a, b) => relevance(b) - relevance(a) || b.soDaDat - a.soDaDat).slice(0, 3)
}

export function challengeAction(c: Challenge, trip: Community['hanhTrinh'], readingSlug?: string): { to: string; label: string; private?: boolean } {
  const explore = '/kham-pha' + qs({ tinhThanhId: c.tinhThanhId, loaiDiSanId: c.loaiDiSanId })
  const slug = c.slug && encodeURIComponent(c.slug)
  switch (c.loai) {
    case 'CHECK_IN':
      if (!c.diSanId && (c.tinhThanhId || c.loaiDiSanId)) return { to: explore, label: 'Chọn di sản' }
      return { to: '/check-in' + qs({ diSanId: c.diSanId }), label: 'Đi check-in', private: true }
    case 'KIEN_THUC': {
      const article = slug || (!c.diSanId && !c.tinhThanhId && !c.loaiDiSanId && readingSlug && encodeURIComponent(readingSlug))
      return article ? { to: `/di-san/${article}#bai-kiem-tra`, label: 'Đọc và làm bài' }
        : { to: explore, label: 'Tìm bài kiểm tra' }
    }
    case 'TRAI_NGHIEM':
      return { to: slug && c.traiNghiemId ? '/trai-nghiem/' + slug : '/trai-nghiem', label: 'Xem trải nghiệm' }
    case 'TINH_THANH':
      return { to: explore, label: 'Tìm điểm đến' }
    case 'NHAT_KY':
      return { to: '/so-tay' + qs({ hanhTrinhId: trip?.hanhTrinhId }), label: 'Mở sổ tay', private: true }
    case 'DONG_GOP':
      return { to: '/dong-gop' + qs({ diSanId: c.diSanId }), label: 'Gửi đóng góp', private: true }
  }
}
