import type { Contribution, Heritage } from '../../shared/types'

export type ContributionType = 'DI_SAN_MOI' | 'BO_SUNG'
export type ContributionStep = 1 | 2 | 3

export type EnrichedContribution = Contribution & {
  tenNguoiGui?: string | null
  tuLieuId?: number | null
  tuLieuCongKhai?: boolean
  anhTrongThuVien?: boolean
  tenDiSan?: string | null
  tenTinhThanh?: string | null
  tenLoaiDiSan?: string | null
}

export type ContributionDraft = {
  type: ContributionType
  heritageId: string
  title: string
  description: string
  provinceId: string
  kindId: string
  address: string
  lat: string
  lng: string
  urlNguon: string
  existingPhotoPath: string | null
  retryingFromId: number | null
  retryingReason: string | null
}

export type ContributionValidationErrors = Partial<{
  heritageId: string
  title: string
  description: string
  provinceId: string
  kindId: string
  address: string
  lat: string
  lng: string
  urlNguon: string
  image: string
}>

export const MAX_IMAGE_BYTES = 32 * 1024 * 1024
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_TITLE_LENGTH = 200
export const MAX_DESCRIPTION_LENGTH = 1600
export const MAX_ADDRESS_LENGTH = 250
export const MAX_URL_LENGTH = 1000

export const historyStatusFilters = [
  ['', 'Tất cả'],
  ['CHO_DUYET', 'Chờ duyệt'],
  ['DA_DUYET', 'Đã duyệt'],
  ['TU_CHOI', 'Từ chối'],
  ['DA_RUT', 'Đã rút'],
] as const

export type HistoryStatusFilter = (typeof historyStatusFilters)[number][0]

export function createInitialDraft(targetDiSanId?: string | null): ContributionDraft {
  const cleanTarget = targetDiSanId?.trim() ?? ''
  return {
    type: cleanTarget ? 'BO_SUNG' : 'DI_SAN_MOI',
    heritageId: cleanTarget,
    title: '',
    description: '',
    provinceId: '',
    kindId: '',
    address: '',
    lat: '',
    lng: '',
    urlNguon: '',
    existingPhotoPath: null,
    retryingFromId: null,
    retryingReason: null,
  }
}

export function draftFromRejected(row: EnrichedContribution): ContributionDraft {
  const type: ContributionType = row.loai === 'BO_SUNG' ? 'BO_SUNG' : 'DI_SAN_MOI'
  return {
    type,
    heritageId: row.diSanId != null ? String(row.diSanId) : '',
    title: row.tieuDe ?? '',
    description: row.noiDung ?? '',
    provinceId: row.tinhThanhId != null ? String(row.tinhThanhId) : '',
    kindId: row.loaiDiSanId != null ? String(row.loaiDiSanId) : '',
    address: row.diaChi ?? '',
    lat: row.viDo != null ? formatCoordinate(row.viDo) : '',
    lng: row.kinhDo != null ? formatCoordinate(row.kinhDo) : '',
    urlNguon: row.urlNguon ?? '',
    existingPhotoPath: row.anhPath ?? null,
    retryingFromId: row.dongGopId,
    retryingReason: row.lyDo ?? null,
  }
}

export function formatCoordinate(value: number): string {
  return Number(value.toFixed(6)).toString()
}

export function parseCoordinate(raw: string, min: number, max: number): number | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num < min || num > max) return undefined
  return num
}

export function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return true
  if (trimmed.length > MAX_URL_LENGTH) return false
  try {
    const parsed = new URL(trimmed)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0
  } catch {
    return false
  }
}

export function validateImageFile(file: { size: number; type: string } | null): string | undefined {
  if (!file) return undefined
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return 'Chọn ảnh JPEG, PNG hoặc WebP không rỗng, tối đa 32 MiB.'
  }
  if (file.type && !(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Chọn ảnh JPEG, PNG hoặc WebP không rỗng, tối đa 32 MiB.'
  }
  return undefined
}

export function validateStep1(draft: ContributionDraft, hasPublicHeritage: boolean): ContributionValidationErrors {
  const errors: ContributionValidationErrors = {}
  const title = draft.title.trim()
  const description = draft.description.trim()

  if (draft.type === 'BO_SUNG') {
    if (!draft.heritageId || !hasPublicHeritage) {
      errors.heritageId = 'Hãy chọn một di sản đang công khai để bổ sung tư liệu.'
    }
  } else {
    if (!draft.provinceId || !(Number(draft.provinceId) >= 1)) {
      errors.provinceId = 'Hãy chọn tỉnh, thành phố của di sản.'
    }
    if (!draft.kindId || !(Number(draft.kindId) >= 1)) {
      errors.kindId = 'Hãy chọn loại hình di sản.'
    }
  }

  if (!title) {
    errors.title = draft.type === 'DI_SAN_MOI' ? 'Hãy nhập tên di sản.' : 'Hãy nhập tiêu đề tư liệu.'
  } else if (title.length > MAX_TITLE_LENGTH) {
    errors.title = `Tiêu đề tối đa ${MAX_TITLE_LENGTH} ký tự.`
  }

  if (!description) {
    errors.description = 'Hãy nhập nội dung mô tả hoặc tư liệu chi tiết.'
  } else if (description.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Nội dung tối đa ${MAX_DESCRIPTION_LENGTH.toLocaleString('vi-VN')} ký tự.`
  }

  return errors
}

export function validateStep2(draft: ContributionDraft, imageError?: string): ContributionValidationErrors {
  const errors: ContributionValidationErrors = {}

  if (draft.type === 'DI_SAN_MOI') {
    const address = draft.address.trim()
    if (!address) {
      errors.address = 'Hãy nhập địa chỉ cụ thể của di sản.'
    } else if (address.length > MAX_ADDRESS_LENGTH) {
      errors.address = `Địa chỉ tối đa ${MAX_ADDRESS_LENGTH} ký tự.`
    }

    if (parseCoordinate(draft.lat, -90, 90) === undefined) {
      errors.lat = 'Nhập vĩ độ hợp lệ từ -90 đến 90 hoặc chọn trực tiếp trên bản đồ.'
    }
    if (parseCoordinate(draft.lng, -180, 180) === undefined) {
      errors.lng = 'Nhập kinh độ hợp lệ từ -180 đến 180 hoặc chọn trực tiếp trên bản đồ.'
    }
  }

  const url = draft.urlNguon.trim()
  if (url) {
    if (url.length > MAX_URL_LENGTH) {
      errors.urlNguon = `Liên kết nguồn tối đa ${MAX_URL_LENGTH.toLocaleString('vi-VN')} ký tự.`
    } else if (!isValidHttpUrl(url)) {
      errors.urlNguon = 'Nguồn tham khảo phải bắt đầu bằng http:// hoặc https://.'
    }
  }

  if (imageError) {
    errors.image = imageError
  }

  return errors
}

export function validateAll(
  draft: ContributionDraft,
  hasPublicHeritage: boolean,
  imageError?: string,
): ContributionValidationErrors {
  return {
    ...validateStep1(draft, hasPublicHeritage),
    ...validateStep2(draft, imageError),
  }
}

export function hasErrors(errors: ContributionValidationErrors): boolean {
  return Object.values(errors).some(Boolean)
}

export function buildSubmissionPayload(
  draft: ContributionDraft,
  requestId: string,
  photoPath?: string | null,
) {
  const base = {
    maYeuCau: requestId,
    loai: draft.type,
    tieuDe: draft.title.trim(),
    noiDung: draft.description.trim(),
    urlNguon: draft.urlNguon.trim() || null,
    anhPath: photoPath ?? null,
  }

  if (draft.type === 'DI_SAN_MOI') {
    return {
      ...base,
      diSanId: null,
      tinhThanhId: Number(draft.provinceId),
      loaiDiSanId: Number(draft.kindId),
      diaChi: draft.address.trim(),
      viDo: parseCoordinate(draft.lat, -90, 90)!,
      kinhDo: parseCoordinate(draft.lng, -180, 180)!,
    }
  }

  return {
    ...base,
    diSanId: Number(draft.heritageId),
    tinhThanhId: null,
    loaiDiSanId: null,
    diaChi: null,
    viDo: null,
    kinhDo: null,
  }
}

export function summarizeContributionCounts(counts?: readonly { trangThai: string; soLuong: number }[]) {
  const byStatus: Record<string, number> = {}
  let total = 0
  if (!counts) return { total: undefined as number | undefined, byStatus }
  for (const row of counts) {
    byStatus[row.trangThai] = (byStatus[row.trangThai] ?? 0) + row.soLuong
    total += row.soLuong
  }
  return { total, byStatus }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MiB`
}

export function filterHeritageChoices(choices: readonly Heritage[], query: string): Heritage[] {
  const needle = query.trim().toLocaleLowerCase('vi-VN')
  if (!needle) return [...choices]
  return choices.filter(place =>
    `${place.ten} ${place.tinhThanh} ${place.diaChi} ${place.loaiDiSan}`
      .toLocaleLowerCase('vi-VN')
      .includes(needle),
  )
}
