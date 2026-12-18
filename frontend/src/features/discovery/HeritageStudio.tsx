import { useRef, useState } from 'react'
import { api, upload } from '../../shared/api'
import { numberOrNull } from '../../shared/format'
import { useAction } from '../../shared/hooks'
import { Feedback } from '../../shared/ui'
import type { Catalog } from '../../shared/types'
import type { RecordData } from './CultureCatalog'

type Props = {
  data?: RecordData; catalog: Catalog; onSaved: (id: number) => void; cancel: () => void; autoSlug?: boolean
  setDirty: (value: boolean) => void; setBusy: (value: boolean) => void
}
function slugify(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-').slice(0, 160).replace(/^-|-$/g, '')
}
export function HeritageStudio({ data, catalog, onSaved, cancel, setDirty, setBusy, autoSlug=false }: Props) {
  const row = data?.diSan
  const action = useAction()
  const [slug, setSlug] = useState(row?.slug ?? '')
  const [custom, setCustom] = useState(!!row)
  const [status, setStatus] = useState(row?.trangThai ?? 'NHAP')
  const uploads = useRef(new WeakMap<File, string>())
  async function attachment(file: FormDataEntryValue | null, current?: string) {
    if (!(file instanceof File) || !file.size) return current ?? null
    const path = uploads.current.get(file) ?? await upload(file)
    uploads.current.set(file, path)
    return path
  }
  return <form className="cu-form" onChange={() => setDirty(true)} onSubmit={async e => {
    e.preventDefault()
    if (action.busy) return
    const fields = new FormData(e.currentTarget)
    const value = (key: string) => String(fields.get(key) ?? '').trim()
    if (row && status !== row.trangThai && !window.confirm(status === 'CONG_KHAI'
      ? `Công khai “${value('ten')}” trên trang Khám phá?` : `Chuyển “${row.ten}” sang ${status === 'AN' ? 'trạng thái ẩn' : 'bản nháp'}? Khách sẽ không xem được trang này.`)) return
    setBusy(true)
    const result = await action.run(async () => {
      if (!autoSlug && ['gan', 'danh-muc'].includes(slug)) throw Error('Đường dẫn này dành riêng cho hệ thống. Hãy nhập đường dẫn khác.')
      if (!value('ten') || !value('tomTat') || !value('diaChi')) throw Error('Nhập đủ tên, địa chỉ và tóm tắt.')
      const cover = await attachment(fields.get('cover'), row?.anhBiaPath)
      const video = await attachment(fields.get('video'), fields.has('removeVideo') ? undefined : row?.videoPath)
      const saved = await api<{diSanId: number}>('/quan-tri/di-san' + (row ? '/' + row.diSanId : ''), row ? 'PUT' : 'POST', {
        ten: value('ten'), slug: autoSlug && !row ? (slug || 'di-san') : slug, tuTaoDuongDan:autoSlug && !row, trangThai: status, phienBan: row?.phienBan, diaChi: value('diaChi'),
        tomTat: value('tomTat'), noiDung: value('noiDung') || null, viDo: +value('viDo'), kinhDo: +value('kinhDo'),
        tinhThanhId: +value('tinh'), loaiDiSanId: +value('loai'), chuDeIds: fields.getAll('topic').map(Number),
        giaVeThamKhao: numberOrNull(value('gia')), thoiLuongPhut: numberOrNull(value('minutes')),
        banKinhCheckInM: +value('radius'), saiSoGpsToiDaM: +value('gps'), anhBiaPath: cover, videoPath: video,
      })
      return row?.diSanId ?? saved.diSanId
    })
    setBusy(false)
    if (result) onSaved(result)
  }}>
    <fieldset disabled={action.busy}>
      <legend>Thông tin cơ bản</legend>
      <label>Tên di sản<input name="ten" required maxLength={200} defaultValue={row?.ten} onChange={e => { if (!custom) setSlug(slugify(e.target.value)) }}/></label>
      {!autoSlug && <label>Đường dẫn trang di sản<input name="slug" value={slug} readOnly={!!row} onChange={e => { setCustom(!!e.target.value); setSlug(e.target.value) }} required maxLength={160} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" title="Chữ thường không dấu, số và dấu gạch nối"/></label>}
      <div className="cu-pair">
        <label>Tỉnh, thành phố<select name="tinh" required defaultValue={row?.tinhThanhId ?? ''}><option value="">Chọn tỉnh, thành phố</option>{catalog.tinhThanh.map(x => <option key={x.tinhThanhId} value={x.tinhThanhId}>{x.ten}</option>)}</select></label>
        <label>Loại di sản<select name="loai" required defaultValue={row?.loaiDiSanId ?? ''}><option value="">Chọn loại di sản</option>{catalog.loaiDiSan.map(x => <option key={x.loaiDiSanId} value={x.loaiDiSanId}>{x.ten}</option>)}</select></label>
      </div>
      {!!catalog.chuDe.length && <div className="cu-topics" role="group" aria-label="Chủ đề"><strong>Chủ đề</strong>{catalog.chuDe.map(t => <label key={t.chuDeId}><input type="checkbox" name="topic" value={t.chuDeId} defaultChecked={data?.chuDeIds.includes(t.chuDeId)}/>{t.ten}</label>)}</div>}
      <label>Tóm tắt<textarea name="tomTat" required maxLength={1000} rows={3} defaultValue={row?.tomTat}/></label>
      <label>Lịch sử và thông tin chi tiết<textarea name="noiDung" maxLength={20000} rows={6} defaultValue={row?.noiDung}/><small>Dùng ## trước tiêu đề, **nội dung** cho chữ đậm và cách dòng giữa các đoạn.</small></label>
      <h3>Vị trí và thông tin tham quan</h3>
      <label>Địa chỉ<input name="diaChi" required maxLength={250} defaultValue={row?.diaChi}/></label>
      <div className="cu-pair">
        <label>Vĩ độ<input type="number" required step="any" min="-90" max="90" name="viDo" defaultValue={row?.viDo}/></label>
        <label>Kinh độ<input type="number" required step="any" min="-180" max="180" name="kinhDo" defaultValue={row?.kinhDo}/></label>
        <label>Giá vé tham khảo (đồng)<input name="gia" type="number" min="0" max="999999999999" step="0.01" defaultValue={row?.giaVeThamKhao} placeholder="Chưa có giá"/></label>
        <label>Thời lượng (phút)<input name="minutes" type="number" min="1" max="1440" defaultValue={row?.thoiLuongPhut}/></label>
        <label>Bán kính check-in (m)<input required name="radius" type="number" min="10" max="3000" defaultValue={row?.banKinhCheckInM ?? 150}/></label>
        <label>Sai số GPS tối đa (m)<input required name="gps" type="number" min="5" max="500" defaultValue={row?.saiSoGpsToiDaM ?? 50}/></label>
      </div>
      <h3>Ảnh bìa và video</h3>
      <label>{row?.anhBiaPath ? 'Thay ảnh bìa' : 'Thêm ảnh bìa'}<input type="file" name="cover" accept="image/jpeg,image/png,image/webp"/></label>
      <label>{row?.videoPath ? 'Thay video' : 'Thêm video'}<input type="file" name="video" accept="video/mp4"/></label>
      {row?.videoPath && <label className="check"><input type="checkbox" name="removeVideo"/> Gỡ video hiện tại</label>}
      {row && <label>Trạng thái<select name="status" value={status} onChange={e => setStatus(e.target.value)}><option value="NHAP">Bản nháp</option><option value="CONG_KHAI">Công khai</option><option value="AN">Ẩn</option></select></label>}
      <Feedback error={action.error}/>
      <div className="mod-actions"><button className="button primary">{action.busy ? 'Đang lưu…' : !row ? 'Tạo bản nháp' : status === 'CONG_KHAI' && row.trangThai !== status ? 'Lưu và công khai' : 'Lưu hồ sơ'}</button>
        <button className="button quiet" type="button" onClick={cancel}>Hủy</button></div>
    </fieldset>
  </form>
}
