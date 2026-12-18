import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, ApiError, upload } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Empty, Feedback, LoadState, MediaGallery } from '../../shared/ui'
import { vnDateTime } from './bookingModel'
import { memberReviewState, reviewPayload } from './reviewModel'
import type { Eligibility, OwnReview, PublicReview } from './reviewModel'

export function ExperienceReviews({ id, slug, member, sessionLoading }: { id: number; slug: string; member: boolean; sessionLoading: boolean }) {
  const [page, setPage] = useState(1)
  const root = useRef<HTMLElement>(null), { hash } = useLocation()
  useEffect(() => { if (hash === '#danh-gia') root.current?.scrollIntoView() }, [hash, id])
  const endpoint = `/trai-nghiem/${id}/danh-gia`
  const list = useResource<PublicReview[]>(`${endpoint}?trang=${page}`)
  return <section className="surface block" id="danh-gia" ref={root}>
    <p className="eyebrow">SAU CHUYẾN ĐI</p><h2>Đánh giá của người tham gia</h2>
    <LoadState {...list} retry={list.reload} />
    {list.data?.length === 0 && <Empty title={page === 1 ? 'Chưa có đánh giá công khai.' : 'Đã hết đánh giá.'} />}
    {list.data?.map((r, i) => <article className="record" key={`${r.taoLucUtc}:${i}`}>
      <strong>{r.soSao}/5 sao</strong><small>{r.tenNguoiViet} · {vnDateTime(r.taoLucUtc)}</small>
      {r.noiDung && <p className="exp-note">{r.noiDung}</p>}
      <MediaGallery title={'Tệp đính kèm của ' + r.tenNguoiViet} items={[{ anhPath: r.anhPath ?? undefined }, { videoPath: r.videoPath ?? undefined }]} />
    </article>)}
    {(page > 1 || list.data?.length === 20) && <div className="pager">
      <button className="button outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page}</span>
      <button className="button outline" disabled={page >= 5000 || list.data?.length !== 20} onClick={() => setPage(page + 1)}>Trang sau</button></div>}
    {sessionLoading ? <LoadState loading /> : member ? <MemberReview endpoint={endpoint} refreshPublic={() => { if (page === 1) list.reload(); else setPage(1) }} />
      : <p><Link className="text-link" to="/dang-nhap" state={{ from: '/trai-nghiem/' + encodeURIComponent(slug) + '#danh-gia' }}>Đăng nhập để đánh giá</Link> sau khi vé được ghi nhận đã tham gia.</p>}
  </section>
}

function MemberReview({ endpoint, refreshPublic }: { endpoint: string; refreshPublic: () => void }) {
  const [revision, setRevision] = useState(0)
  const mine = useResource<Eligibility>(endpoint + '/toi?v=' + revision), action = useAction()
  const state = mine.data && memberReviewState(mine.data)
  const refresh = () => { setRevision(n => n + 1); refreshPublic() }
  async function change(work: () => Promise<unknown>, message: string) {
    await action.run(async () => {
      try { await work() } catch (error) {
        if (error instanceof ApiError && [403, 404, 409].includes(error.status)) refresh()
        throw error
      }
      refresh()
    }, message)
  }
  return <div className="block"><h3>Đánh giá của bạn</h3><LoadState {...mine} retry={mine.reload} />
    {state === 'not-attended' && <p>Chỉ vé ở trạng thái “Đã tham gia” mới mở quyền đánh giá. <Link className="text-link" to="/yeu-cau-tham-gia">Xem vé của tôi</Link></p>}
    {state === 'hidden' && <p>Đánh giá của bạn đang được quản trị viên ẩn. Đánh giá không hiển thị công khai và không thể sửa hoặc xóa.</p>}
    {(state === 'edit' || state === 'create') && mine.data && <ReviewEditor key={revision} old={mine.data.danhGia} busy={action.busy}
      save={f => change(async () => api(endpoint, 'PUT', await reviewPayload(f, mine.data!.danhGia, upload)), 'Đã lưu đánh giá.')}
      remove={() => change(() => api(endpoint, 'DELETE'), 'Đã xóa đánh giá.')} />}
    <Feedback error={action.error} message={action.message} />
  </div>
}

function ReviewEditor({ old, busy, save, remove }: { old: OwnReview | null; busy: boolean; save: (f: FormData) => Promise<void>; remove: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false)
  return <><form className="form-stack" onSubmit={e => { e.preventDefault(); if (!busy) void save(new FormData(e.currentTarget)) }}>
    <label>Điểm đánh giá<select name="soSao" defaultValue={old?.soSao ?? ''} required><option value="" disabled>Chọn số sao</option>
      {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} sao</option>)}</select></label>
    <label>Nhận xét (không bắt buộc)<textarea name="noiDung" rows={3} maxLength={1000} defaultValue={old?.noiDung ?? ''} /></label>
    <details><summary>Ảnh và video đính kèm</summary><p className="exp-hint">Mỗi tệp tối đa 32 MiB. Để trống để giữ tệp hiện tại.</p>
      <div className="form-grid"><label>{old?.anhPath ? 'Thay ảnh' : 'Thêm ảnh'}<input type="file" name="anhPath" accept="image/jpeg,image/png,image/webp" /></label>
        <label>{old?.videoPath ? 'Thay video' : 'Thêm video'}<input type="file" name="videoPath" accept="video/mp4" /></label></div>
      {old?.anhPath && <label className="check"><input type="checkbox" name="remove-anhPath" />Gỡ ảnh hiện tại</label>}
      {old?.videoPath && <label className="check"><input type="checkbox" name="remove-videoPath" />Gỡ video hiện tại</label>}
    </details>
    <div className="inline"><button className="button primary" disabled={busy || confirm}>{old ? 'Cập nhật đánh giá' : 'Gửi đánh giá'}</button>
      {old && !confirm && <button className="button outline" type="button" disabled={busy} onClick={() => setConfirm(true)}>Xóa đánh giá</button>}</div>
  </form>
    {confirm && <div className="exp-confirm"><p>Xóa đánh giá và các tệp đính kèm khỏi trải nghiệm này?</p><div className="inline">
      <button className="button primary" disabled={busy} onClick={() => void remove()}>Xác nhận xóa</button>
      <button className="button outline" disabled={busy} onClick={() => setConfirm(false)}>Giữ đánh giá</button></div></div>}
  </>
}
