import { useState } from 'react'
import { ArrowRight, RefreshCw, Search, ShieldCheck, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSession } from './session'
import { api, qs } from '../../shared/api'
import { Empty, Feedback, LoadState, PageTitle } from '../../shared/ui'
import { useAction, useResource } from '../../shared/hooks'
import type { Page, Role } from '../../shared/types'

type AccountRow = { nguoiDungId: number; hoTen: string; email?: string; hoatDong: boolean; vaiTro: Role[] }
export function AdminPage() {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [role, setRole] = useState<Role | ''>('')
  const [status, setStatus] = useState('')
  const list = useResource<Page<AccountRow>>('/quan-tri/tai-khoan' + qs({ q: query, trang: page }))
  // The server paginates name/email searches. These two refinements apply only to the loaded page.
  const shown = list.data?.muc.filter(row => (!role || row.vaiTro.includes(role)) && (!status || row.hoatDong === (status === 'active')))
  const localFilters = Boolean(role || status)
  const { profile } = useSession()
  const action = useAction()
  async function toggle(account: AccountRow, change: Partial<{ hoatDong: boolean; doiTac: boolean; kiemDuyetVanHoa: boolean }>) {
    const effect = change.hoatDong === false ? 'Khóa tài khoản – người này sẽ không thể thao tác trong hệ thống'
      : change.hoatDong === true ? 'Mở lại tài khoản' : change.doiTac !== undefined ? (change.doiTac ? 'Cấp quyền đối tác' : 'Gỡ quyền đối tác')
      : change.kiemDuyetVanHoa ? 'Cấp quyền duyệt và công khai bài đóng góp' : 'Gỡ quyền kiểm duyệt'
    if (!window.confirm(`${effect} cho ${account.hoTen} (#${account.nguoiDungId})?`)) return
    await action.run(async () => {
      await api('/quan-tri/tai-khoan/' + account.nguoiDungId + '/truy-cap', 'PUT', {
        hoatDong: account.hoatDong, doiTac: account.vaiTro.includes('DOI_TAC'),
        kiemDuyetVanHoa: account.vaiTro.includes('KIEM_DUYET_VAN_HOA'), ...change,
      })
      list.reload()
    })
  }
  return <div className="workspace admin-page admin-accounts">
    <PageTitle eyebrow="QUẢN TRỊ HỆ THỐNG" title="Tài khoản và phân quyền" text="Quản lý truy cập và phân công quyền đối tác, kiểm duyệt văn hóa cho từng tài khoản." />
    <nav className="admin-related" aria-label="Liên kết quản trị liên quan"><Link to="/quan-tri/noi-dung"><UsersRound size={17} /> Quản trị nội dung <ArrowRight size={15} /></Link>
      <Link to="/kiem-duyet"><ShieldCheck size={17} /> Hàng chờ kiểm duyệt <ArrowRight size={15} /></Link></nav>
    <section className="surface admin-panel" aria-labelledby="account-list-title">
      <div className="admin-section-heading"><div><h2 id="account-list-title">Danh sách tài khoản</h2><p>Tìm theo họ tên hoặc email để điều chỉnh quyền truy cập.</p></div>
        {list.data && <span className="admin-count">{list.data.tong.toLocaleString('vi-VN')} tài khoản</span>}</div>
      <div className="admin-toolbar"><label className="admin-search">Tìm tài khoản<span className="admin-search-field"><Search size={18} aria-hidden="true" /><input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} placeholder="Nhập tên hoặc email…" /></span></label>
        <label>Vai trò trong trang<select value={role} onChange={e => setRole(e.target.value as Role | '')}><option value="">Tất cả vai trò</option><option value="QUAN_TRI">Quản trị viên</option><option value="KIEM_DUYET_VAN_HOA">Cán bộ văn hóa</option><option value="DOI_TAC">Đối tác</option><option value="THANH_VIEN">Thành viên</option></select></label>
        <label>Trạng thái trong trang<select value={status} onChange={e => setStatus(e.target.value)}><option value="">Tất cả trạng thái</option><option value="active">Đang hoạt động</option><option value="inactive">Đã khóa</option></select></label>
        <div className="admin-actions">{(query || localFilters) && <button className="button quiet" type="button" onClick={() => { setQuery(''); setPage(1); setRole(''); setStatus('') }}>Xóa bộ lọc</button>}
          <button className="button outline" type="button" onClick={list.reload} disabled={list.loading}><RefreshCw size={16} aria-hidden="true" /> Làm mới</button></div></div>
      <p className="admin-note"><ShieldCheck size={18} aria-hidden="true" /><span>Mọi thay đổi quyền đều cần xác nhận. Tài khoản của bạn và quản trị viên được bảo vệ, không thể chỉnh sửa tại đây.</span></p>
      <LoadState {...list} retry={list.reload} /><Feedback error={action.error} message={action.message} />
      {shown && shown.length > 0 && <div className="table-wrap"><table className="admin-responsive-table admin-account-table"><caption className="admin-visually-hidden">Trạng thái tài khoản và các quyền có thể thay đổi</caption><thead><tr><th scope="col">Tài khoản</th><th scope="col">Trạng thái</th><th scope="col">Quyền kiểm duyệt</th><th scope="col">Quyền đối tác</th><th scope="col">Thao tác</th></tr></thead>
        <tbody>{shown.map(row => { const self = row.nguoiDungId === profile?.nguoiDungId; const locked = row.vaiTro.includes('QUAN_TRI') || self
          return <tr key={row.nguoiDungId}><td data-label="Tài khoản"><div className="admin-identity"><strong>{row.hoTen}</strong><small>#{row.nguoiDungId} · {row.email || 'Chưa có email'}</small>
              {locked && <span className="admin-role-tag">{self ? 'Tài khoản của bạn' : 'Quản trị viên'}</span>}</div></td>
            <td data-label="Trạng thái"><span className={'admin-status ' + (row.hoatDong ? 'is-active' : 'is-inactive')}>{row.hoatDong ? 'Đang hoạt động' : 'Đã khóa'}</span></td>
            <td data-label="Kiểm duyệt"><label className="check"><input aria-label={`Quyền kiểm duyệt của ${row.hoTen}`} type="checkbox" checked={row.vaiTro.includes('KIEM_DUYET_VAN_HOA')} disabled={locked || action.busy}
              onChange={e => void toggle(row, { kiemDuyetVanHoa: e.target.checked })} /> Cán bộ văn hóa</label></td>
            <td data-label="Đối tác"><label className="check"><input aria-label={`Quyền đối tác của ${row.hoTen}`} type="checkbox" checked={row.vaiTro.includes('DOI_TAC')} disabled={locked || action.busy}
              onChange={e => void toggle(row, { doiTac: e.target.checked })} /> Đối tác</label></td>
            <td data-label="Thao tác">{locked ? <span className="admin-muted">Được bảo vệ</span> : <button className={'button outline' + (row.hoatDong ? ' admin-danger' : '')} aria-label={`${row.hoatDong ? 'Khóa' : 'Mở khóa'} tài khoản ${row.hoTen}`} disabled={action.busy} onClick={() => void toggle(row, { hoatDong: !row.hoatDong })}>{row.hoatDong ? 'Khóa tài khoản' : 'Mở khóa'}</button>}</td></tr>
        })}</tbody></table></div>}
      {list.data?.tong === 0 && <Empty title="Không tìm thấy tài khoản."><p>Thử tìm bằng tên hoặc email khác.</p></Empty>}
      {list.data && list.data.tong > 0 && shown?.length === 0 && <Empty title="Không có tài khoản phù hợp trên trang này."><p>Thay đổi bộ lọc hoặc xem trang khác.</p></Empty>}
      {list.data && list.data.tong > 0 && <nav className="admin-pagination" aria-label="Phân trang tài khoản"><span className="admin-result-count" role="status">{localFilters ? `Khớp bộ lọc: ${shown?.length ?? 0} / ${list.data.muc.length} tài khoản trên trang` : `Hiển thị ${(page - 1) * 30 + 1}–${Math.min(page * 30, list.data.tong)} / ${list.data.tong} tài khoản`}</span>
        <div><button className="button outline" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Trang trước</button>
          <span>Trang {page} / {Math.ceil(list.data.tong / 30)}</span><button className="button outline" disabled={page * 30 >= list.data.tong} onClick={() => setPage(p => p + 1)}>Trang sau</button></div></nav>}
    </section>
  </div>
}

