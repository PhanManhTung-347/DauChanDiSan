import { useState } from 'react'
import { Save, Send, X } from 'lucide-react'
import { api, upload } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import type { Experience, Gallery } from '../../shared/types'
import { Feedback, LoadState, Status } from '../../shared/ui'
import { PreviewFile } from '../experiences/ExperienceInspection'
import { experienceIllustration, experienceMedia } from '../experiences/experienceMedia'
import { AdminDialog } from './AdminList'

const base = '/quan-tri/trai-nghiem'
type EditorProps = { id?: number; close: () => void; saved: () => void }
type Options = {
  doiTac: { doiTacId: number; ten: string; tinhThanh: string }[]
  diSan: { diSanId: number; ten: string; tinhThanh: string }[]
}
type Detail = {
  traiNghiem: Experience & { doiTacId: number; tenDiSan: string; trangThai: string; phienBan: string }
  media: Gallery[]
}

export function AdminExperienceEditor({ id, close, saved }: EditorProps) {
  const action = useAction()
  const options = useResource<Options>(base + '/lua-chon')
  const preview = useResource<Detail>(id === undefined ? null : `${base}/${id}/xem-truoc`)
  const row = preview.data?.traiNghiem
  const title = id === undefined ? 'Thêm trải nghiệm' : 'Chỉnh sửa trải nghiệm'
  return <AdminDialog label={title} close={close} busy={action.busy} wide>
    <div className="section-heading"><h2>{title}</h2>
      <button type="button" className="button quiet" aria-label="Đóng" onClick={close} disabled={action.busy}><X size={18}/></button>
    </div>
    <LoadState {...options} retry={options.reload}/>
    <LoadState {...preview} retry={preview.reload}/>
    {options.data && (id === undefined || row) && <ExperienceForm key={id ?? 'new'} options={options.data}
      detail={preview.data} action={action} close={close} saved={saved}/>}
  </AdminDialog>
}

function ExperienceForm({ options, detail, action, close, saved }: Omit<EditorProps, 'id'> & {
  options: Options; detail?: Detail; action: ReturnType<typeof useAction>
}) {
  const row = detail?.traiNghiem
  const [place, setPlace] = useState(row?.diSanId ?? 0)
  const inactivePartner = row && !options.doiTac.some(p => p.doiTacId === row.doiTacId)
  const hiddenPlace = row && !options.diSan.some(p => p.diSanId === row.diSanId)
  const blocked = inactivePartner || (hiddenPlace && place === row.diSanId)
  const unavailable = !row && (!options.doiTac.length || !options.diSan.length)
  const cover = row && (experienceMedia(row, detail.media).cover ?? experienceIllustration(row.slug)?.src)
  const busy = action.busy

  return <form className="form-stack" onSubmit={event => {
    event.preventDefault()
    if (busy || unavailable) return
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const guiDuyet = submitter instanceof HTMLButtonElement && submitter.value === 'review'
    const form = new FormData(event.currentTarget)
    const ten = String(form.get('ten')).trim()
    const moTa = String(form.get('moTa')).trim()
    const file = form.get('cover')
    void action.run(async () => {
      if (!ten || !moTa) throw Error('Vui lòng nhập tên và mô tả trải nghiệm.')
      if (guiDuyet && blocked) throw Error('Cần đối tác đang hoạt động và di sản công khai để gửi duyệt.')
      let anhBiaPath: string | undefined
      if (file instanceof File && file.name) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 32 * 1024 * 1024)
          throw Error('Chọn ảnh JPEG, PNG hoặc WebP, tối đa 32 MiB.')
        anhBiaPath = await upload(file)
      }
      await api(row ? `${base}/${row.traiNghiemId}` : base, row ? 'PUT' : 'POST', {
        doiTacId: row?.doiTacId ?? Number(form.get('doiTacId')), diSanId: place, ten, moTa,
        diaDiemTapTrung: String(form.get('diaDiemTapTrung')).trim() || null,
        thoiLuongPhut: Number(form.get('thoiLuongPhut')),
        giaMoiNguoi: form.get('giaMoiNguoi') === '' ? null : Number(form.get('giaMoiNguoi')),
        anhBiaPath, guiDuyet, phienBan: row?.phienBan,
      })
      saved()
    }, '')
  }}>
    {row && <div className="inline"><Status value={row.trangThai}/><span>Đối tác: <strong>{row.tenDoiTac}</strong></span></div>}
    {unavailable && <Feedback error={!options.doiTac.length ? 'Cần ít nhất một đối tác đang hoạt động để tạo trải nghiệm.' : 'Chưa có di sản công khai để tạo trải nghiệm.'}/>}
    <label>Tên trải nghiệm<input name="ten" required maxLength={180} defaultValue={row?.ten} disabled={busy}/></label>
    {!row && <label>Đối tác tổ chức<select name="doiTacId" required defaultValue="" disabled={busy}>
      <option value="">Chọn đối tác</option>
      {options.doiTac.map(p => <option key={p.doiTacId} value={p.doiTacId}>{p.ten} · {p.tinhThanh}</option>)}
    </select></label>}
    <label>Di sản liên quan<select name="diSanId" required value={place || ''} disabled={busy} onChange={e => setPlace(Number(e.target.value))}>
      <option value="">Chọn di sản</option>
      {hiddenPlace && <option value={row.diSanId}>{row.tenDiSan} (chưa công khai)</option>}
      {options.diSan.map(p => <option key={p.diSanId} value={p.diSanId}>{p.ten} · {p.tinhThanh}</option>)}
    </select></label>
    <label>Mô tả<textarea name="moTa" rows={4} required maxLength={15000} defaultValue={row?.moTa} disabled={busy}/></label>
    <label>Điểm tập trung<input name="diaDiemTapTrung" maxLength={250} defaultValue={row?.diaDiemTapTrung ?? ''} disabled={busy}/></label>
    <div className="form-grid">
      <label>Thời lượng (phút)<input name="thoiLuongPhut" type="number" min={1} max={1440} required defaultValue={row?.thoiLuongPhut ?? 60} disabled={busy}/></label>
      <label>Giá mỗi người (đồng)<input name="giaMoiNguoi" type="number" min={0} max={999999999999} placeholder="Liên hệ" defaultValue={row?.giaMoiNguoi ?? ''} disabled={busy}/></label>
    </div>
    <div className="inline">
      {row && cover && <span className="adm-thumb"><PreviewFile base={`${base}/${row.traiNghiemId}`} path={cover} title="Ảnh hiện tại"/></span>}
      <label>Ảnh bìa<input type="file" name="cover" accept="image/jpeg,image/png,image/webp" disabled={busy}/></label>
    </div>
    <small>{row ? 'Không chọn ảnh mới để giữ ảnh hiện tại. ' : ''}JPEG, PNG hoặc WebP, tối đa 32 MiB.</small>
    {blocked && <p className="admin-note" role="status">{inactivePartner ? 'Đối tác ngừng hoạt động.' : 'Di sản chưa công khai.'} Chỉ có thể lưu bản nháp.</p>}
    {row?.trangThai === 'CONG_KHAI' ? <label className="check">
      <input type="checkbox" required disabled={busy}/>
      Tôi hiểu rằng sau khi lưu, trải nghiệm sẽ ngừng hiển thị cho đến khi được duyệt lại.
    </label> : <small>Trải nghiệm chỉ hiển thị công khai sau khi được duyệt.</small>}
    <Feedback error={action.error}/>
    <div className="adm-dialog-actions">
      <button type="button" className="button quiet" onClick={close} disabled={busy}>Hủy</button>
      <button type="submit" value="draft" className="button outline" disabled={busy || unavailable}><Save size={16}/>Lưu bản nháp</button>
      <button type="submit" value="review" className="button primary" disabled={busy || unavailable || blocked}><Send size={16}/>Gửi duyệt</button>
    </div>
  </form>
}
