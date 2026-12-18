export type FavoriteKind = 'DI_SAN' | 'TRAI_NGHIEM' | 'LUU_TRU' | 'AN_UONG'

export type FavoriteRef = {
  loai: FavoriteKind
  id: number
}

export type FavoriteItem = {
  loai: FavoriteKind
  id: number
  ten: string
  slug: string
  tinhThanhId?: number | null
  tinhThanh?: string | null
  phanLoai?: string | null
  anhBiaPath?: string | null
  gia?: number | null
  donVi?: string | null
  luuLucUtc: string
}

export type FavoriteStats = {
  tong: number
  nhom: { loai: FavoriteKind; soLuong: number }[]
  tinhThanh: { tinhThanhId: number; ten: string }[]
}

export type FavoriteListResponse = {
  muc: FavoriteItem[]
  tong: number
  trang: number
  kichThuoc: number
}

export function favoriteKey(loai: FavoriteKind, id: number): string {
  return `${loai}:${id}`
}

export function favoriteKindFromService(loaiDichVu: string): FavoriteKind {
  return loaiDichVu === 'QUAN_AN' ? 'AN_UONG' : 'LUU_TRU'
}

export function favoriteDetailPath(item: Pick<FavoriteItem, 'loai' | 'slug'>): string {
  const slug = encodeURIComponent(item.slug)
  if (item.loai === 'DI_SAN') return '/di-san/' + slug
  if (item.loai === 'TRAI_NGHIEM') return '/trai-nghiem/' + slug
  return '/luu-tru-an-uong/' + slug
}

export const favoriteKindLabels: Record<FavoriteKind, string> = {
  DI_SAN: 'Di sản',
  TRAI_NGHIEM: 'Trải nghiệm',
  LUU_TRU: 'Lưu trú',
  AN_UONG: 'Ăn uống',
}
