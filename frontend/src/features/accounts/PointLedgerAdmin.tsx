import { useEffect, useRef, useState } from 'react'
import { api, qs } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import type { Page } from '../../shared/types'
import { Empty, Feedback, LoadState } from '../../shared/ui'
import { vnDateTime } from '../experiences/bookingModel'

const path = '/quan-tri/so-diem'
const sources = {
  CHECK_IN: 'Check-in', TINH_THANH: 'Tỉnh thành', TRAI_NGHIEM: 'Trải nghiệm',
  KIEN_THUC: 'Kiến thức', DONG_GOP: 'Đóng góp', THU_THACH: 'Thử thách',
}
type Entry = {
  nguoiDungId: number; hoTen: string; loai: keyof typeof sources; nguonId: string
  lyDo: string; diem: number; lucUtc: string; thuHoiLucUtc: string | null; lyDoThuHoi: string | null
}

function RevokeDialog({ entry, close, saved }: { entry: Entry; close: () => void; saved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const action = useAction()
  const [reason, setReason] = useState('')
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog className="surface admin-revoke-dialog" ref={dialog} aria-labelledby="revoke-title"
    onCancel={e => { e.preventDefault(); if (!action.busy) close() }}>
    <form className="form-stack" onSubmit={e => {
      e.preventDefault()
      if (!reason.trim() || action.busy) return
      void action.run(async () => {
        const { nguoiDungId, loai, nguonId } = entry
        await api(path + '/thu-hoi', 'POST', { nguoiDungId, loai, nguonId, lyDo: reason.trim() })
        saved()
      }, '')
    }}>
      <h2 id="revoke-title">Thu hồi {entry.diem} điểm?</h2>
      <div><strong>{entry.hoTen} · #{entry.nguoiDungId}</strong>
        <p>{sources[entry.loai]} #{entry.nguonId} · {vnDateTime(entry.lucUtc)}</p><p>{entry.lyDo}</p></div>
      <p className="admin-note">{entry.loai === 'CHECK_IN'
        ? 'Thu hồi check-in cũng làm mất hiệu lực các điểm và huy hiệu dựa trên lần check-in này. Không thể hoàn tác.'
        : 'Thao tác này không thể hoàn tác. Khoản điểm và lý do thu hồi vẫn được lưu trong sổ điểm.'}</p>
      <label>Lý do thu hồi (bắt buộc, tối đa 500 ký tự)<textarea required rows={4} maxLength={500} value={reason}
        disabled={action.busy} onChange={e => setReason(e.target.value)} /></label>
      <Feedback error={action.error} />
      <div className="admin-actions"><button className="button outline" type="button" disabled={action.busy} onClick={close}>Hủy</button>
        <button className="button outline admin-danger" disabled={action.busy || !reason.trim()}>{action.busy ? 'Đang thu hồi…' : 'Xác nhận thu hồi'}</button></div>
    </form>
  </dialog>
}

const initialFilters = { q: '', loai: '', daThuHoi: '' }
export function PointLedgerAdmin() {
  const [filters, setFilters] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Entry>()
  const [message, setMessage] = useState('')
  const list = useResource<Page<Entry>>(path + qs({ ...filters, trang: page }))
  const data = list.data
  const pages = data ? Math.ceil(data.tong / data.kichThuoc) : 0
  function filter(values: Partial<typeof initialFilters>) {
    setMessage(''); setPage(1); setFilters({ ...filters, ...values })
  }
  return <section className="surface admin-panel">
    <div className="admin-section-heading"><div><h2>Lịch sử điểm</h2><p>Sắp xếp theo thời gian ghi nhận gần nhất, giờ Việt Nam. Lịch sử bao gồm cả điểm đã thu hồi.</p></div>
      {data && <span className="admin-count">{data.tong} khoản điểm</span>}
    </div>
    <div className="admin-toolbar">
      <label className="admin-search">Tìm tài khoản<input type="search" placeholder="Tên, email hoặc mã tài khoản…" maxLength={120} value={filters.q} onChange={e => filter({ q: e.target.value })} /></label>
      <label>Nguồn điểm<select value={filters.loai} onChange={e => filter({ loai: e.target.value })}><option value="">Tất cả nguồn</option>
        {Object.entries(sources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Trạng thái<select value={filters.daThuHoi} onChange={e => filter({ daThuHoi: e.target.value })}>
        <option value="">Tất cả trạng thái</option><option value="false">Chưa thu hồi</option><option value="true">Đã thu hồi</option></select></label>
      {Object.values(filters).some(Boolean) && <button type="button" className="button quiet" onClick={() => filter(initialFilters)}>Xóa bộ lọc</button>}
      <button type="button" className="button outline" onClick={list.reload}>Tải lại</button>
    </div>
    <Feedback message={message} />
    <LoadState {...list} retry={list.reload} />
    {data?.muc.length === 0 && <Empty title="Không có khoản điểm phù hợp trên trang này." />}
    {!!data?.muc.length && <div className="table-wrap"><table className="admin-responsive-table">
      <thead><tr><th>Tài khoản</th><th>Nguồn điểm</th><th>Ghi nhận lúc</th><th>Điểm</th><th>Kiểm duyệt</th></tr></thead>
      <tbody>{data.muc.map(row => <tr key={`${row.nguoiDungId}:${row.loai}:${row.nguonId}`}>
        <td><strong>{row.hoTen}</strong><small>Tài khoản #{row.nguoiDungId}</small></td>
        <td data-label="Nguồn điểm"><span>{sources[row.loai]} #{row.nguonId}<small>{row.lyDo}</small></span></td>
        <td data-label="Ghi nhận lúc">{vnDateTime(row.lucUtc)}</td>
        <td data-label="Điểm">{row.thuHoiLucUtc ? <s>{row.diem}</s> : <strong>{row.diem}</strong>}</td>
        <td data-label="Kiểm duyệt">{row.thuHoiLucUtc
          ? <div className="admin-identity"><span className="admin-status is-inactive">Đã thu hồi</span><small>{vnDateTime(row.thuHoiLucUtc)}</small><small>{row.lyDoThuHoi}</small></div>
          : row.diem > 0 ? <button type="button" className="button outline admin-danger" onClick={() => { setMessage(''); setSelected(row) }}>Thu hồi</button> : 'Không cộng điểm'}</td>
      </tr>)}</tbody>
    </table></div>}
    {data && (pages > 1 || page > 1) && <nav className="admin-pagination" aria-label="Phân trang sổ điểm">
      <span role="status">Trang {page} / {Math.max(page, pages)}</span>
      <div><button type="button" className="button outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button>
        <button type="button" className="button outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Trang sau</button></div>
    </nav>}
    {selected && <RevokeDialog entry={selected} close={() => setSelected(undefined)} saved={() => {
      setMessage(`Đã thu hồi ${selected.diem} điểm của ${selected.hoTen} (#${selected.nguoiDungId}).`)
      setSelected(undefined)
      if (filters.daThuHoi === 'false' && page > 1 && data?.muc.length === 1) setPage(page - 1)
      else list.reload()
    }} />}
  </section>
}
