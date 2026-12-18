import { useState } from 'react'
import { Mail, RefreshCw, Search, ShieldCheck, UserPlus } from 'lucide-react'
import { AccountInvitations, type InvitationView } from './AccountInvitations'
import { useSession } from './session'
import { Avatar } from './Avatar'
import { api, qs } from '../../shared/api'
import { Empty, Feedback, LoadState, PageTitle } from '../../shared/ui'
import { useAction, useResource } from '../../shared/hooks'
import type { Page, Role } from '../../shared/types'

type AccountRow = { nguoiDungId: number; hoTen: string; email?: string; emailDaXacMinh?: boolean; anhDaiDienPath?: string; hoatDong: boolean; vaiTro: Role[] }
export function AdminPage() {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [role, setRole] = useState<Role | ''>('')
  const [status, setStatus] = useState('')
  const [invitations, setInvitations] = useState<InvitationView>()
  const { profile } = useSession()
  const isAdmin = profile?.vaiTro.includes('QUAN_TRI')
  const list = useResource<Page<AccountRow>>(isAdmin ? '/quan-tri/tai-khoan' + qs({
    q: query.trim(), vaiTro: role, hoatDong: status, trang: page,
  }) : null)
  const shown = list.data?.muc
  const currentPage = list.data?.trang ?? page
  const pageCount = list.data ? Math.ceil(list.data.tong / list.data.kichThuoc) : 0
  const offset = list.data ? (currentPage - 1) * list.data.kichThuoc : 0
  const hasFilters = Boolean(query.trim() || role || status)
  const action = useAction()
  function canEdit(account: AccountRow) {
    return isAdmin && account.nguoiDungId !== profile?.nguoiDungId && !account.vaiTro.includes('QUAN_TRI')
  }
  async function toggle(account: AccountRow, change: Partial<{ hoatDong: boolean; doiTac: boolean; kiemDuyetVanHoa: boolean }>) {
    if (!canEdit(account) || action.busy) return
    const target = `${account.hoTen} (#${account.nguoiDungId})`
    const effect = change.hoatDong !== undefined ? (change.hoatDong ? 'Mở khóa tài khoản của' : 'Khóa tài khoản của')
      : change.doiTac !== undefined ? (change.doiTac ? 'Cấp quyền đối tác cho' : 'Thu hồi quyền đối tác của')
      : change.kiemDuyetVanHoa ? 'Cấp quyền kiểm duyệt văn hóa cho' : 'Thu hồi quyền kiểm duyệt văn hóa của'
    if (!window.confirm(`${effect} ${target}?`)) return
    await action.run(async () => {
      await api('/quan-tri/tai-khoan/' + account.nguoiDungId + '/truy-cap', 'PUT', change)
      list.reload()
    }, `Đã cập nhật tài khoản ${target}.`)
  }
  return <div className="workspace admin-page admin-accounts">
    <PageTitle eyebrow="QUẢN TRỊ HỆ THỐNG" title="Tài khoản và phân quyền" text="Quản lý truy cập và phân công quyền đối tác, kiểm duyệt văn hóa cho từng tài khoản.">
      {isAdmin && <div className="admin-actions">
        <button className="button outline" type="button" disabled={action.busy} onClick={() => setInvitations('pending')}><Mail size={17} aria-hidden="true" /> Lời mời đang chờ</button>
        <button className="button primary" type="button" disabled={action.busy} onClick={() => setInvitations('create')}><UserPlus size={17} aria-hidden="true" /> Thêm tài khoản</button>
      </div>}
    </PageTitle>
    {isAdmin && invitations && <AccountInvitations initial={invitations} close={() => { setInvitations(undefined); list.reload() }} />}
    <section className="surface admin-panel" aria-labelledby="account-list-title">
      <div className="admin-section-heading"><div><h2 id="account-list-title">Danh sách tài khoản</h2><p>Tìm theo họ tên hoặc email, có dấu hoặc không dấu.</p></div>
        {list.data && <span className="admin-count" role="status">{list.data.tong.toLocaleString('vi-VN')} tài khoản{hasFilters ? ' phù hợp' : ''}</span>}</div>
      <div className="admin-toolbar"><label className="admin-search">Tìm tài khoản<span className="admin-search-field"><Search size={18} aria-hidden="true" /><input type="search" maxLength={320} value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} placeholder="Nhập họ tên hoặc email…" /></span></label>
        <label>Vai trò<select value={role} onChange={e => { setRole(e.target.value as Role | ''); setPage(1) }}>
          <option value="">Tất cả vai trò</option><option value="QUAN_TRI">Quản trị viên</option><option value="KIEM_DUYET_VAN_HOA">Cán bộ văn hóa</option>
          <option value="DOI_TAC">Đối tác</option><option value="THANH_VIEN">Thành viên thường</option></select></label>
        <label>Trạng thái<select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }}>
          <option value="">Tất cả trạng thái</option><option value="true">Đang hoạt động</option><option value="false">Đã khóa</option></select></label>
        <div className="admin-actions">{(query || hasFilters) && <button className="button quiet" type="button" onClick={() => { setQuery(''); setPage(1); setRole(''); setStatus('') }}>Xóa bộ lọc</button>}
          <button className="button outline" type="button" onClick={list.reload} disabled={list.loading}><RefreshCw size={16} aria-hidden="true" /> Làm mới</button></div></div>
      <p className="admin-note"><ShieldCheck size={18} aria-hidden="true" /><span>Mọi thay đổi quyền đều cần xác nhận. Tài khoản của bạn và quản trị viên được bảo vệ, không thể chỉnh sửa tại đây.</span></p>
      <LoadState {...list} retry={list.reload} /><Feedback error={action.error} message={action.message} />
      {shown && shown.length > 0 && <div className="table-wrap"><table className="admin-responsive-table admin-account-table"><caption className="admin-visually-hidden">Trạng thái tài khoản và các quyền có thể thay đổi</caption><thead><tr><th scope="col">Tài khoản</th><th scope="col">Trạng thái</th><th scope="col">Quyền kiểm duyệt</th><th scope="col">Quyền đối tác</th><th scope="col">Thao tác</th></tr></thead>
        <tbody>{shown.map(row => {
          const self = row.nguoiDungId === profile?.nguoiDungId
          const locked = !canEdit(row)
          return <tr key={row.nguoiDungId}><td data-label="Tài khoản"><div className="admin-member"><Avatar path={row.anhDaiDienPath} name={row.hoTen}/><div className="admin-identity"><strong>{row.hoTen}</strong><small>#{row.nguoiDungId} · {row.email || 'Chưa có email'}</small>
              {locked && <span className="admin-role-tag">{self ? 'Quản trị viên (bạn)' : 'Quản trị viên'}</span>}
              {row.vaiTro.length === 1 && row.vaiTro.includes('THANH_VIEN') && <span className="admin-role-tag">Thành viên thường</span>}</div></div></td>
            <td data-label="Trạng thái"><span className={'admin-status ' + (row.hoatDong ? 'is-active' : 'is-inactive')}>{row.hoatDong ? 'Đang hoạt động' : 'Đã khóa'}</span>{row.email && row.emailDaXacMinh===false && <small>Chưa xác minh email</small>}</td>
            <td data-label="Kiểm duyệt"><label className="check"><input aria-label={`Quyền kiểm duyệt của ${row.hoTen}`} type="checkbox" checked={row.vaiTro.includes('KIEM_DUYET_VAN_HOA')} disabled={locked || action.busy}
              onChange={e => void toggle(row, { kiemDuyetVanHoa: e.target.checked })} /> Cán bộ văn hóa</label></td>
            <td data-label="Đối tác"><label className="check"><input aria-label={`Quyền đối tác của ${row.hoTen}`} type="checkbox" checked={row.vaiTro.includes('DOI_TAC')} disabled={locked || action.busy}
              onChange={e => void toggle(row, { doiTac: e.target.checked })} /> Đối tác</label></td>
            <td data-label="Thao tác">{locked ? <span className="admin-muted">Được bảo vệ</span> : <button className={'button outline' + (row.hoatDong ? ' admin-danger' : '')} aria-label={`${row.hoatDong ? 'Khóa' : 'Mở khóa'} tài khoản ${row.hoTen}`} disabled={action.busy} onClick={() => void toggle(row, { hoatDong: !row.hoatDong })}>{row.hoatDong ? 'Khóa tài khoản' : 'Mở khóa'}</button>}</td></tr>
        })}</tbody></table></div>}
      {list.data?.tong === 0 && (hasFilters
        ? <Empty title="Không tìm thấy tài khoản phù hợp."><p>Thử từ khóa khác hoặc xóa bộ lọc.</p></Empty>
        : <Empty title="Chưa có tài khoản." />)}
      {list.data && list.data.tong > 0 && <nav className="admin-pagination" aria-label="Phân trang tài khoản">
        <span className="admin-result-count" role="status">Hiển thị {(offset + 1).toLocaleString('vi-VN')}–{(offset + list.data.muc.length).toLocaleString('vi-VN')} / {list.data.tong.toLocaleString('vi-VN')} tài khoản</span>
        <div><button className="button outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Trang trước</button>
          <span>Trang {currentPage} / {pageCount}</span>
          <button className="button outline" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Trang sau</button></div></nav>}
    </section>
  </div>
}

