export type ReviewContent = { soSao: number; noiDung: string | null; anhPath: string | null; videoPath: string | null }
export type PublicReview = ReviewContent & { tenNguoiViet: string; taoLucUtc: string }
export type OwnReview = ReviewContent & { congKhai: boolean; taoLucUtc: string }
export type Eligibility = { daThamGia: boolean; danhGia: OwnReview | null }
export type ModeratedReview = PublicReview & { nguoiDungId: number; congKhai: boolean }

export function memberReviewState({ daThamGia, danhGia }: Eligibility) {
  if (danhGia?.congKhai === false) return 'hidden'
  if (!daThamGia) return 'not-attended'
  return danhGia ? 'edit' : 'create'
}

// Only an explicit replacement or removal changes an attachment, including a seeded attachment not owned by the member.
export async function reviewPayload(form: FormData, old: OwnReview | null, upload: (file: File) => Promise<string>): Promise<ReviewContent> {
  const soSao = Number(form.get('soSao')), noiDung = String(form.get('noiDung') ?? '').trim() || null
  if (!Number.isInteger(soSao) || soSao < 1 || soSao > 5) throw new Error('Hãy chọn từ 1 đến 5 sao.')
  if (noiDung && noiDung.length > 1000) throw new Error('Nhận xét không được vượt quá 1.000 ký tự.')
  const attachment = (field: 'anhPath' | 'videoPath', allowed: string[]) => {
    const file = form.get(field)
    if (!(file instanceof File) || !file.name) return form.has('remove-' + field) ? null : old?.[field] ?? null
    if (form.has('remove-' + field)) throw new Error('Hãy chọn thay tệp hoặc gỡ tệp, không chọn cả hai.')
    if (!allowed.includes(file.type) || !file.size || file.size > 32 * 1024 * 1024)
      throw new Error('Chỉ nhận ảnh JPEG, PNG, WebP hoặc video MP4; mỗi tệp từ 1 byte đến 32 MiB.')
    return file
  }
  const image = attachment('anhPath', ['image/jpeg', 'image/png', 'image/webp']), video = attachment('videoPath', ['video/mp4'])
  return { soSao, noiDung, anhPath: image instanceof File ? await upload(image) : image,
    videoPath: video instanceof File ? await upload(video) : video }
}

export function publicationActions(status: string, activePartner: boolean, publicHeritage: boolean) {
  return { publish: ['CHO_DUYET', 'AN'].includes(status) && activePartner && publicHeritage,
    hide: ['CHO_DUYET', 'CONG_KHAI'].includes(status) }
}
