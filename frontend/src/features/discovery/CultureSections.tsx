import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, qs } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Pager } from '../../shared/Pager'
import { Empty, Feedback, LoadState, ProtectedPhoto, Status } from '../../shared/ui'
import { vnDate } from '../../shared/format'
import type { Page } from '../../shared/types'
import { useSession } from '../accounts/session'
import type { RecordData } from './CultureCatalog'
import { Stars } from './HeritageReading'
import { VideoPreview } from './HeritageAlbum'

type Props = { data: RecordData; reload: () => void }
const days = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật']
export function Hours({ data, reload }: Props) {
  const action = useAction()
  const [editing, edit] = useState<RecordData['gioThamQuan'][number]>()
  const path = `/quan-tri/di-san/${data.diSan.diSanId}/gio-tham-quan`
  return <>
    <h3>Giờ tham quan</h3>
    <form className="cu-form" key={editing?.gioThamQuanId ?? 'add'} onSubmit={e => {
      e.preventDefault()
      const f = new FormData(e.currentTarget)
      void action.run(async () => {
        const open = String(f.get('open')), close = String(f.get('close'))
        if (open >= close) throw Error('Giờ đóng phải sau giờ mở.')
        await api(editing ? `${path}/${editing.gioThamQuanId}` : path, editing ? 'PUT' : 'POST', {
          thuTrongTuan: Number(f.get('day')), gioMo: open + ':00', gioDong: close + ':00',
        })
        edit(undefined); reload()
      }, 'Đã lưu giờ tham quan.')
    }}>
      <label>Ngày trong tuần<select name="day" defaultValue={editing?.thuTrongTuan ?? 1}>{days.map((day, i) => <option key={day} value={i+1}>{day}</option>)}</select></label>
      <div className="cu-pair"><label>Giờ mở<input name="open" type="time" required defaultValue={editing?.gioMo.slice(0,5)}/></label>
        <label>Giờ đóng<input name="close" type="time" required defaultValue={editing?.gioDong.slice(0,5)}/></label></div>
      <div className="mod-actions"><button className="button primary" disabled={action.busy}>{editing ? 'Lưu giờ' : 'Thêm khung giờ'}</button>
        {editing && <button type="button" className="button quiet" disabled={action.busy} onClick={() => edit(undefined)}>Hủy</button>}</div>
    </form>
    <Feedback error={action.error} message={action.message}/>
    {!data.gioThamQuan.length && <p>Chưa có khung giờ tham quan.</p>}
    {data.gioThamQuan.map(h => <div className="cu-line cu-hour" key={h.gioThamQuanId}>
      <strong>{days[h.thuTrongTuan - 1]} · {h.gioMo.slice(0,5)} – {h.gioDong.slice(0,5)}</strong>
      <div><button className="button quiet" disabled={action.busy} onClick={() => { action.clearError(); edit(h) }}>Sửa</button>
        <button className="button quiet" disabled={action.busy} onClick={() => {
          if (window.confirm('Gỡ khung giờ này khỏi hồ sơ?')) void action.run(async () => {
            await api(`${path}/${h.gioThamQuanId}`, 'DELETE'); if (editing === h) edit(undefined); reload()
          }, 'Đã gỡ khung giờ.')
        }}>Gỡ</button></div>
    </div>)}
  </>
}

export function Sources({ data, reload }: Props) {
  const action = useAction()
  const admin = useSession().profile?.vaiTro.includes('QUAN_TRI')
  const place = data.diSan
  return <>
    <h3>Tư liệu và nguồn tham khảo</h3>
    <p>Tư liệu thêm tại đây cần quản trị viên duyệt trước khi hiển thị trên trang công khai.</p>
    <details><summary>Thêm nguồn tư liệu</summary>
      <form className="cu-form" onSubmit={e => {
        e.preventDefault()
        const form = e.currentTarget, f = new FormData(form)
        void action.run(async () => {
          await api(`/quan-tri/di-san/${place.diSanId}/tu-lieu`, 'POST', { ...Object.fromEntries(f), urlNguon: f.get('urlNguon') || null })
          form.reset(); reload()
        }, 'Đã thêm tư liệu chờ duyệt.')
      }}>
        <label>Tiêu đề<input name="tieuDe" maxLength={200} required/></label>
        <label>Trích yếu<textarea name="trichYeu" maxLength={1600} rows={4} required/></label>
        <label>Nguồn<input name="nguon" maxLength={200} required/></label>
        <label>Liên kết nguồn<input type="url" name="urlNguon" pattern="https?://.+" maxLength={1000} placeholder="https://…"/></label>
        <button className="button primary" disabled={action.busy}>Lưu tư liệu</button>
      </form>
    </details>
    <Feedback error={action.error} message={action.message}/>
    {!data.tuLieu.length && <Empty title="Chưa có tư liệu."/>}
    {data.tuLieu.map(t => <article className="cu-item" key={t.tuLieuId}>
      <div className="cu-line"><strong>{t.tieuDe}</strong><Status value={t.congKhai ? 'CONG_KHAI' : t.nguoiDuyetId ? 'AN' : 'CHO_DUYET'}/></div>
      <p>{t.trichYeu}</p><small>Nguồn: {t.urlNguon && /^https?:\/\//i.test(t.urlNguon) ? <a href={t.urlNguon} className="text-link" target="_blank" rel="noreferrer">{t.nguon}</a> : t.nguon}</small>
      <div className="mod-actions">
        {admin && <button className="button outline" disabled={action.busy} onClick={() => {
          if (window.confirm(`${t.congKhai ? 'Ẩn' : 'Duyệt'} tư liệu “${t.tieuDe}”?`)) void action.run(async () => {
            await api(`/quan-tri/di-san/tu-lieu/${t.tuLieuId}/cong-khai`, 'PUT', { congKhai: !t.congKhai }); reload()
          }, t.congKhai ? 'Đã ẩn tư liệu.' : 'Đã duyệt tư liệu.')
        }}>{t.congKhai ? 'Ẩn tư liệu' : 'Duyệt tư liệu'}</button>}
        {place.trangThai === 'CONG_KHAI' && t.congKhai && <Link target="_blank" rel="noreferrer" className="text-link" to={`/di-san/${place.slug}#tu-lieu-${t.tuLieuId}`}>Xem tư liệu đã đăng</Link>}
      </div>
    </article>)}
  </>
}

type Review = { nguoiDungId: number; tenNguoiViet?: string; taoLucUtc: string; soSao: number; noiDung?: string; congKhai: boolean; anhPath?: string; videoPath?: string }
export function Reviews({ id }: { id: number }) {
  const [page, setPage] = useState(1)
  const path = `/quan-tri/di-san/${id}/danh-gia`
  const reviews = useResource<Page<Review>>(path + qs({ trang: page }))
  const action = useAction()
  return <>
    <h3>Đánh giá của khách tham quan{reviews.data && ` (${reviews.data.tong})`}</h3>
    <LoadState {...reviews} retry={reviews.reload}/><Feedback error={action.error} message={action.message}/>
    {reviews.data?.tong === 0 && <Empty title="Chưa có đánh giá."/>}
    {reviews.data?.muc.map(r => <article className="cu-item" key={r.nguoiDungId}>
      <div className="cu-line"><strong>{r.tenNguoiViet || `Thành viên #${r.nguoiDungId}`}</strong><Status value={r.congKhai ? 'CONG_KHAI' : 'AN'}/></div>
      <div className="mod-actions"><Stars value={r.soSao}/><small>{vnDate(r.taoLucUtc)}</small></div>
      {r.noiDung && <p>{r.noiDung}</p>}
      {r.anhPath && !r.anhPath.startsWith('demo/') && <ProtectedPhoto path={r.anhPath} alt="Ảnh đánh giá"/>}
      {r.videoPath && !r.videoPath.startsWith('demo/') && <VideoPreview path={r.videoPath}/>}
      <div><button className="button outline" disabled={action.busy} onClick={() => {
        if (window.confirm(r.congKhai ? 'Ẩn đánh giá và tệp đính kèm khỏi trang công khai?' : 'Khôi phục đánh giá này?')) void action.run(async () => {
          await api(`${path}/${r.nguoiDungId}/cong-khai`, 'PUT', { congKhai: !r.congKhai }); reviews.reload()
        }, r.congKhai ? 'Đã ẩn đánh giá.' : 'Đã khôi phục đánh giá.')
      }}>{r.congKhai ? 'Ẩn đánh giá' : 'Khôi phục đánh giá'}</button></div>
    </article>)}
    {reviews.data && <Pager page={page} size={reviews.data.kichThuoc} total={reviews.data.tong} change={setPage} label="Phân trang đánh giá"/>}
  </>
}
