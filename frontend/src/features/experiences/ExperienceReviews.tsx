import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, ApiError, upload } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Feedback, LoadState } from '../../shared/ui'
import { PenLine, Star } from 'lucide-react'
import { ReviewWall } from './ReviewWall'
import { memberReviewState, reviewPayload } from './reviewModel'
import type { Eligibility, OwnReview } from './reviewModel'

export function ExperienceReviews({ id, slug, member, sessionLoading }: { id: number; slug: string; member: boolean; sessionLoading: boolean }) {
  const [version, setVersion] = useState(0)
  const root = useRef<HTMLElement>(null), { hash } = useLocation()
  useEffect(() => { if (hash === '#danh-gia') root.current?.scrollIntoView() }, [hash, id])
  const endpoint = `/trai-nghiem/${id}/danh-gia`
  return <section className="surface block rv-section" id="danh-gia" ref={root}>
    <p className="eyebrow">SAU CHUYẾN ĐI</p><h2>Đánh giá của người tham gia</h2>
    <ReviewWall key={`${id}/${version}`} endpoint={endpoint} />
    <div className="rv-mine"><h3><PenLine size={19} /> Đánh giá của bạn</h3>
      {sessionLoading ? <LoadState loading /> : member ? <MemberReview key={id} endpoint={endpoint} refreshPublic={() => setVersion(n => n + 1)} />
        : <Link className="text-link" to="/dang-nhap" state={{ from: '/trai-nghiem/' + encodeURIComponent(slug) + '#danh-gia' }}>Đăng nhập để đánh giá</Link>}
    </div>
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
  return <div><LoadState {...mine} retry={mine.reload} />
    {state === 'not-attended' && <p>Bạn có thể viết đánh giá khi đối tác xác nhận bạn đã tham gia. <Link className="text-link" to="/yeu-cau-tham-gia">Xem vé của tôi</Link></p>}
    {state === 'hidden' && <p>Đánh giá của bạn đang được quản trị viên ẩn. Đánh giá không hiển thị công khai và không thể sửa hoặc xóa.</p>}
    {(state === 'edit' || state === 'create') && mine.data && <ReviewEditor key={revision} old={mine.data.danhGia} busy={action.busy}
      save={f => change(async () => api(endpoint, 'PUT', await reviewPayload(f, mine.data!.danhGia, upload)), 'Đã lưu đánh giá.')}
      remove={() => change(() => api(endpoint, 'DELETE'), 'Đã xóa đánh giá.')} />}
    <Feedback error={action.error} message={action.message} />
  </div>
}

function ReviewEditor({ old, busy, save, remove }: { old: OwnReview | null; busy: boolean; save: (f: FormData) => Promise<void>; remove: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false)
  const [stars, setStars] = useState(old?.soSao ?? 0)
  return <><form className="form-stack" onSubmit={e => { e.preventDefault(); if (!busy) void save(new FormData(e.currentTarget)) }}>
    <fieldset className="rv-picker" disabled={busy}><legend>Trải nghiệm của bạn thế nào?</legend>
      {[1, 2, 3, 4, 5].map(n => <label key={n}>
        <input type="radio" name="soSao" required value={n} checked={stars === n} onChange={() => setStars(n)} aria-label={`${n} sao`} />
        <Star size={27} fill={stars >= n ? 'currentColor' : 'none'} strokeWidth={1.5} />
      </label>)}<span>{['Chọn số sao', 'Rất không hài lòng', 'Không hài lòng', 'Bình thường', 'Hài lòng', 'Rất hài lòng'][stars]}</span>
    </fieldset>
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
