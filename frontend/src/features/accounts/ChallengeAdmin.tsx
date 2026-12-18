import { useState } from 'react'
import { api } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Empty, Feedback, LoadState } from '../../shared/ui'
import { vnDateTime } from '../experiences/bookingModel'
import { AdminSearch } from './AdminList'
import { fold } from './adminSearch'

const path = '/quan-tri/thu-thach'
const scopeLabels = { diSanId: 'Di sản', tinhThanhId: 'Tỉnh thành', loaiDiSanId: 'Loại di sản', traiNghiemId: 'Trải nghiệm' }
type Scope = keyof typeof scopeLabels
type ScopeLists = Record<Scope, { id: number; ten: string }[]>
const rules = {
  CHECK_IN: 'Check-in tại các di sản khác nhau',
  KIEN_THUC: 'Đạt bài kiểm tra ở các di sản khác nhau',
  TINH_THANH: 'Ghé thăm các tỉnh thành khác nhau',
  TRAI_NGHIEM: 'Tham gia các trải nghiệm khác nhau',
  NHAT_KY: 'Viết nhật ký gắn với check-in tại các di sản khác nhau',
  DONG_GOP: 'Đóng góp được duyệt',
}
type Kind = keyof typeof rules
type Challenge = Partial<Record<Scope, number | null>> & {
  thuThachId: number; ten: string; moTa: string; loai: Kind; tenPhamVi: string | null
  mucTieu: number; diemThuong: number; tenHuyHieu: string | null; batDauUtc: string; ketThucUtc: string | null
  hoatDong: boolean; soThamGia: number; soHoanThanh: number
}

function ChallengeForm({ saved }: { saved: (name: string) => void }) {
  const [kind, setKind] = useState<Kind>('CHECK_IN')
  const [scope, setScope] = useState<Scope | ''>('')
  const scopes: Scope[] = kind === 'CHECK_IN' || kind === 'KIEN_THUC' ? ['diSanId', 'tinhThanhId', 'loaiDiSanId']
    : kind === 'TRAI_NGHIEM' ? ['traiNghiemId', 'tinhThanhId'] : []
  const options = useResource<ScopeLists>(scope ? path + '/pham-vi' : null)
  const single = scope === 'diSanId' || scope === 'traiNghiemId'
  const journal = kind === 'NHAT_KY'
  const action = useAction()
  return <div className="admin-wide-form">
    <p className="admin-note">Thử thách được bật ngay khi tạo. Sau khi tạo, bạn chỉ có thể bật hoặc ẩn, không thể sửa quy tắc hay phần thưởng.</p>
    <LoadState {...options} retry={options.reload} />
    <form className="form-stack" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const field = (key: string) => String(form.get(key) ?? '').trim()
      void action.run(async () => {
        const ten = field('ten'), moTa = field('moTa')
        if (!ten || !moTa) throw Error('Nhập tên và mô tả thử thách.')
        const diemThuong = journal ? 0 : Number(field('diemThuong'))
        if (diemThuong > 0 && diemThuong < 20) throw Error('Điểm thưởng phải là 0 hoặc từ 20 đến 100.')
        const batDauUtc = field('start') ? new Date(field('start') + '+07:00').toISOString() : null
        const ketThucUtc = field('end') ? new Date(field('end') + '+07:00').toISOString() : null
        if (ketThucUtc && ketThucUtc <= (batDauUtc ?? new Date().toISOString())) throw Error('Thời gian kết thúc phải sau thời gian bắt đầu.')
        await api(path, 'POST', {
          ten, moTa, loai: kind, ...(scope ? { [scope]: Number(field('scope')) } : {}),
          mucTieu: single ? 1 : Number(field('mucTieu')), diemThuong, tenHuyHieu: field('badge') || null,
          batDauUtc, ketThucUtc, hoatDong: true,
        })
        saved(ten)
      }, '')
    }}>
      <label>Tên thử thách<input name="ten" required maxLength={160} /></label>
      <label>Loại thử thách<select value={kind} onChange={e => { setKind(e.target.value as Kind); setScope('') }}>
        {Object.entries(rules).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Mô tả<textarea name="moTa" required maxLength={600} /></label>
      {scopes.length > 0 && <label>Phạm vi<select value={scope} onChange={e => setScope(e.target.value as Scope | '')}>
        <option value="">Không giới hạn</option>{scopes.map(key => <option key={key} value={key}>{scopeLabels[key]}</option>)}
      </select></label>}
      {scope && <label>{scopeLabels[scope]}<select name="scope" key={scope} required defaultValue="">
        <option value="">Chọn {scopeLabels[scope].toLowerCase()}</option>
        {options.data?.[scope].map(x => <option key={x.id} value={x.id}>{x.ten} · #{x.id}</option>)}
      </select></label>}
      <label>Mục tiêu {single ? '(cố định)' : '(1–1.000)'}<input key={single ? 'one' : 'many'} name="mucTieu" type="number" required min={1} max={1000} readOnly={single} defaultValue={1} /></label>
      <label>Điểm thưởng {journal ? '(nhật ký không cộng điểm)' : '(0 hoặc 20–100)'}<input key={String(journal)} name="diemThuong" type="number" required min={0} max={100} readOnly={journal} defaultValue={0} /></label>
      <label>Tên huy hiệu (tùy chọn)<input name="badge" maxLength={120} /></label>
      <label>Bắt đầu (giờ Việt Nam, để trống để bắt đầu ngay)<input type="datetime-local" name="start" /></label>
      <label>Kết thúc (giờ Việt Nam, không bắt buộc)<input type="datetime-local" name="end" /></label>
      <Feedback error={action.error} />
      <button className="button primary" disabled={action.busy || (!!scope && !options.data)}>{action.busy ? 'Đang tạo…' : 'Tạo và bật thử thách'}</button>
    </form>
  </div>
}

export function ChallengeAdmin() {
  const list = useResource<Challenge[]>(path)
  const action = useAction()
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const shown = list.data?.filter(row => (!status || String(row.hoatDong) === status) && fold(row.ten + ' ' + (row.tenPhamVi ?? '')).includes(fold(search)))
  return <>
    <section className="surface admin-panel">
      <div className="admin-section-heading"><div><h2>Quản lý thử thách</h2>
        <p>Khi ẩn thử thách, hệ thống ngừng ghi nhận hoạt động mới và giữ nguyên điểm đã nhận.</p></div>
        <button type="button" className="button primary" aria-expanded={creating} onClick={() => { setCreating(!creating); setCreated('') }}>
          {creating ? 'Đóng biểu mẫu' : 'Tạo thử thách'}
        </button>
      </div>
      {creating && <ChallengeForm saved={name => { setCreating(false); setCreated(`Đã tạo và bật “${name}”.`); list.reload() }} />}
      <Feedback message={created} />
    </section>
    <section className="surface admin-panel">
      <div className="admin-section-heading"><div><h2>Danh sách thử thách</h2><p>Số người tham gia bao gồm cả người đã hoàn thành. Thời gian tính theo giờ Việt Nam.</p></div>
        {shown && <span className="admin-count">{shown.length} thử thách</span>}
      </div>
      <div className="admin-toolbar"><AdminSearch value={search} change={setSearch} placeholder="Tìm thử thách hoặc phạm vi"/>
        <label><span className="admin-visually-hidden">Trạng thái</span><select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">Tất cả trạng thái</option><option value="true">Đã bật</option><option value="false">Đang ẩn</option></select></label>
        {(search||status) && <button className="button quiet" onClick={()=>{setSearch('');setStatus('')}}>Xóa bộ lọc</button>}</div>
      <Feedback error={action.error} message={action.message} />
      <LoadState {...list} retry={list.reload} />
      {shown?.length === 0 && <Empty title={list.data?.length ? 'Không có thử thách phù hợp.' : 'Chưa có thử thách.'} />}
      {!!shown?.length && <div className="table-wrap"><table className="admin-responsive-table">
        <thead><tr><th>Thử thách</th><th>Phần thưởng</th><th>Tham gia</th><th>Hoàn thành</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
        <tbody>{shown.map(row => {
          const scope = (Object.keys(scopeLabels) as Scope[]).find(key => row[key] != null)
          return <tr key={row.thuThachId}>
            <td><strong>{row.ten} · #{row.thuThachId}</strong><small>{row.moTa}</small>
              <small>{rules[row.loai]} · Mục tiêu: {row.mucTieu}</small>
              {scope && <small>{scopeLabels[scope]}: {row.tenPhamVi} · #{row[scope]}</small>}
              <small>{vnDateTime(row.batDauUtc)} – {row.ketThucUtc ? vnDateTime(row.ketThucUtc) : 'Không thời hạn'}</small></td>
            <td data-label="Phần thưởng"><span>{row.diemThuong} điểm{row.tenHuyHieu && <small>Huy hiệu: {row.tenHuyHieu}</small>}</span></td>
            <td data-label="Tham gia">{row.soThamGia}</td><td data-label="Hoàn thành">{row.soHoanThanh}</td>
            <td data-label="Trạng thái"><span className={'admin-status ' + (row.hoatDong ? 'is-active' : 'is-inactive')}>{row.hoatDong ? 'Đã bật' : 'Đang ẩn'}</span></td>
            <td data-label="Thao tác"><div className="admin-actions">
              <button className="button outline" type="button" disabled={action.busy} aria-label={(row.hoatDong ? 'Ẩn ' : 'Bật ') + row.ten} onClick={() => {
                if (row.hoatDong && !confirm(`Ẩn “${row.ten}” và tạm dừng ghi nhận hoạt động mới? Điểm đã nhận vẫn được giữ.`)) return
                setCreated('')
                void action.run(async () => {
                  await api(`${path}/${row.thuThachId}/hoat-dong`, 'PUT', { hoatDong: !row.hoatDong })
                  list.reload()
                }, `Đã ${row.hoatDong ? 'ẩn' : 'bật'} “${row.ten}”.`)
              }}>{row.hoatDong ? 'Ẩn' : 'Bật'}</button>
            </div></td>
          </tr>
        })}</tbody>
      </table></div>}
    </section>
  </>
}
