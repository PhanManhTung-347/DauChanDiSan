import { useState } from 'react'
import { Copy, RefreshCw } from 'lucide-react'
import { sendPasswordResetEmail } from 'firebase/auth'
import { auth } from './session'
import { api, qs } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Pager } from '../../shared/Pager'
import type { Page } from '../../shared/types'
import { Feedback, LoadState } from '../../shared/ui'
import { AdminDialog } from './AdminList'

type Invitation = { loiMoiId: number; hoTen: string; email: string; hetHanUtc: string }
export type InvitationView = 'create' | 'pending'
const path = '/quan-tri/tai-khoan/loi-moi'
const expires = (row: Invitation) => new Date(row.hetHanUtc).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

export function AccountInvitations({ initial, close }: { initial: InvitationView; close: () => void }) {
  const [view, setView] = useState<InvitationView>(initial)
  const [selected, setSelected] = useState<Invitation>()
  const [page, setPage] = useState(1)
  const pending = () => { setView('pending'); setSelected(undefined) }
  if (selected) return <Instructions row={selected} created={view === 'create'} close={close} pending={pending} />
  if (view === 'create') return <CreateInvitation close={close} created={setSelected} pending={pending} />
  return <PendingInvitations close={close} select={setSelected} page={page} change={setPage} />
}

function CreateInvitation({ close, created, pending }: { close: () => void; created: (row: Invitation) => void; pending: () => void }) {
  const action = useAction()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [invite, setInvite] = useState(false)
  const [added, setAdded] = useState('')
  async function submit() {
    if (action.busy) return
    await action.run(async () => {
      if (!name.trim()) throw new Error('Nhập họ và tên trước khi tiếp tục.')
      const input = { hoTen: name.trim(), email: email.trim() }
      if (invite) return created(await api<Invitation>(path, 'POST', input))
      const result = await api<{email:string}>('/quan-tri/tai-khoan', 'POST', input)
      setAdded(result.email)
      if (!auth) throw Error('Hãy hướng dẫn người nhận chọn Quên mật khẩu ở trang đăng nhập.')
      try { await sendPasswordResetEmail(auth, result.email) }
      catch { throw Error('Chưa gửi được thư đặt mật khẩu. Người nhận có thể chọn Quên mật khẩu ở trang đăng nhập. Không cần tạo lại tài khoản.') }
    }, invite ? '' : 'Đã yêu cầu Firebase gửi liên kết đặt mật khẩu.')
  }
  if (added) return <AdminDialog label="Đã tạo tài khoản" close={close} busy={action.busy}>
    <h2>Đã tạo tài khoản</h2><p><strong>{name.trim()}</strong> · {added}</p>
    {action.busy && <p>Đang gửi thư đặt mật khẩu…</p>}
    <Feedback error={action.error} message={action.message}/>
    <p>Người nhận tự đặt mật khẩu qua email rồi đăng nhập. Nếu email chưa xác minh, chọn “Gửi lại thư xác minh” tại trang đăng nhập.</p>
    <div className="adm-dialog-actions"><button className="button primary" disabled={action.busy} onClick={close}>Đóng</button></div>
  </AdminDialog>
  return <AdminDialog label="Thêm tài khoản" close={close} busy={action.busy}>
    <h2>Thêm tài khoản</h2>
    <div className="admin-actions">{['Tạo trực tiếp','Mời tham gia'].map((label,i)=><button key={label} className={'button '+(invite===!!i?'primary':'outline')} aria-pressed={invite===!!i} disabled={action.busy} onClick={()=>{setInvite(!!i);action.clearError()}}>{label}</button>)}</div>
    <p>{invite?'Lời mời có hiệu lực 7 ngày. Bạn cần sao chép và gửi hướng dẫn cho người được mời.':'Tạo tài khoản Firebase thật và gửi liên kết để người nhận tự đặt mật khẩu.'}</p>
    <form className="form-stack" onSubmit={e => { e.preventDefault(); void submit() }}>
      <label>Họ và tên<input required maxLength={120} autoComplete="off" disabled={action.busy} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>Email<input type="email" required maxLength={254} autoComplete="off" placeholder="ten@example.com" disabled={action.busy} value={email} onChange={e => setEmail(e.target.value)} /></label>
      <p className="admin-note">{invite?'Sau khi đăng nhập bằng email đã xác minh, người được mời sẽ xuất hiện trong danh sách tài khoản.':'Chỉ email đã xác minh mới đăng nhập được.'} Quyền mặc định: Thành viên thường.</p>
      <Feedback error={action.error} />
      {action.error && <button type="button" className="text-link" disabled={action.busy} onClick={pending}>Xem lời mời đang chờ</button>}
      <div className="adm-dialog-actions">
        <button className="button outline" type="button" onClick={close} disabled={action.busy}>Hủy</button>
        <button className="button primary" type="submit" disabled={action.busy}>{action.busy ? 'Đang tạo…' : invite ? 'Tạo lời mời' : 'Tạo tài khoản'}</button>
      </div>
    </form>
  </AdminDialog>
}

function Instructions({ row, created, close, pending }: { row: Invitation; created: boolean; close: () => void; pending: () => void }) {
  const copy = useAction()
  const title = created ? 'Đã tạo lời mời' : 'Hướng dẫn đăng nhập'
  const origin = window.location.origin
  const text = `Bạn được mời tham gia Dấu Chân Di Sản. Trước ${expires(row)}, hãy đăng nhập tại ${origin}/dang-nhap bằng email ${row.email}. Nếu chưa có tài khoản Firebase, hãy đăng ký tại ${origin}/dang-ky với email này, mở thư xác minh rồi đăng nhập.`
  return <AdminDialog label={title} close={close}>
    <h2>{title}</h2>
    <p><strong>{row.hoTen}</strong> · {row.email}</p>
    <p>Chưa gửi email. Hãy chuyển hướng dẫn sau cho người được mời:</p>
    <textarea readOnly rows={6} aria-label="Nội dung lời mời" onFocus={e => e.target.select()} value={text} />
    {['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) && <p className="admin-muted">Liên kết cục bộ chỉ dùng được trên máy đang chạy website.</p>}
    <Feedback error={copy.error} message={copy.message} />
    <div className="admin-actions">
      <button type="button" className="button primary" disabled={copy.busy} onClick={() => void copy.run(async () => {
        try { await navigator.clipboard.writeText(text) }
        catch { throw new Error('Không thể sao chép tự động. Hãy chọn nội dung ở trên và sao chép thủ công.') }
      }, 'Đã sao chép hướng dẫn.')}><Copy size={16} aria-hidden="true" /> Sao chép hướng dẫn</button>
    </div>
    <div className="adm-dialog-actions">
      <button className="button quiet" type="button" onClick={pending}>Lời mời đang chờ</button>
      <button className="button outline" type="button" onClick={close}>Đóng</button>
    </div>
  </AdminDialog>
}

function PendingInvitations({ close, select, page, change }: { close: () => void; select: (row: Invitation) => void; page: number; change: (page: number) => void }) {
  const list = useResource<Page<Invitation>>(path + qs({ trang: page }))
  const action = useAction()
  async function cancel(row: Invitation) {
    if (action.busy || !window.confirm(`Hủy lời mời cho ${row.email}? Thao tác này không khóa tài khoản hoặc ngăn đăng ký thông thường.`)) return
    await action.run(() => api(path + '/' + row.loiMoiId, 'DELETE'), `Đã hủy lời mời cho ${row.email}.`)
    list.reload()
  }
  return <AdminDialog label="Lời mời đang chờ" wide close={close} busy={action.busy}>
    <div className="admin-section-heading"><h2>Lời mời đang chờ</h2>
      <button className="button outline" type="button" onClick={list.reload} disabled={list.loading || action.busy}><RefreshCw size={16} aria-hidden="true" /> Làm mới</button>
    </div>
    <p className="admin-muted">Lời mời biến mất khi người dùng đăng nhập bằng email đã xác minh, khi hết hạn hoặc khi bị hủy.</p>
    <LoadState {...list} retry={list.reload} /><Feedback error={action.error} message={action.message} />
    {list.data?.tong === 0 && <p className="admin-empty-copy">Không có lời mời nào đang chờ.</p>}
    {!!list.data?.tong && <><div className="table-wrap"><table className="admin-responsive-table">
      <thead><tr><th scope="col">Người được mời</th><th scope="col">Hết hạn</th><th scope="col">Thao tác</th></tr></thead>
      <tbody>{list.data.muc.map(row => <tr key={row.loiMoiId}>
        <td><strong>{row.hoTen}</strong><small>{row.email}</small></td>
        <td data-label="Hết hạn">{expires(row)}</td>
        <td data-label="Thao tác"><div className="admin-actions">
          <button className="button outline" type="button" disabled={action.busy} onClick={() => select(row)}>Hướng dẫn</button>
          <button className="button quiet admin-danger" type="button" disabled={action.busy} onClick={() => void cancel(row)}>Hủy lời mời</button>
        </div></td>
      </tr>)}</tbody>
    </table></div>
    <Pager page={list.data.trang} size={list.data.kichThuoc} total={list.data.tong} change={change} label="Phân trang lời mời" /></>}
    <div className="adm-dialog-actions"><button className="button outline" type="button" disabled={action.busy} onClick={close}>Đóng</button></div>
  </AdminDialog>
}
