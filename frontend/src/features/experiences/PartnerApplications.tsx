import { useState } from 'react'
import { Building2, CheckCheck, Mail, MapPin, Phone, Plus, RefreshCw, UserRound } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { AdminDialog, AdminSearch, StateBar, type StateCount, type StateKey } from '../accounts/AdminList'
import { Pager } from '../../shared/Pager'
import type { Catalog, Page } from '../../shared/types'
import { vnDateTime } from './bookingModel'
import { api, qs } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Empty, Feedback, LoadState, PageTitle, Status } from '../../shared/ui'
import { useSession } from '../accounts/session'
type Application = { donId: number; ten: string; trangThai: string; lyDo?: string }
type AdminApplication = Application & { taoLucUtc: string; nguoiGui: string; tinhThanh: string; email: string; dienThoai: string; diaChi: string; moTa: string }

export function PartnerApplicationPage() {
  const { profile, refresh } = useSession()
  const catalog = useResource<Catalog>('/di-san/danh-muc')
  const history = useResource<Application[]>('/don-doi-tac/toi')
  const action = useAction()
  return <><PageTitle eyebrow="HỢP TÁC ĐỊA PHƯƠNG" title="Đăng ký làm đối tác" text="Dành cho đơn vị tổ chức trải nghiệm gắn với di sản." />
    <div className="detail-columns"><section className="surface"><h2><Building2 size={23} /> Hồ sơ đơn vị</h2>
      <LoadState {...catalog} retry={catalog.reload} />
      {profile?.vaiTro.includes('DOI_TAC') ? <Link className="button primary" to="/doi-tac">Vào khu vực đối tác</Link> :
        history.data?.some(x => x.trangThai === 'CHO_DUYET') ? <p>Đơn của bạn đang chờ quản trị viên xét duyệt.</p> :
        !profile?.emailDaXacMinh ? <p>Cần xác minh email trước khi gửi đơn.</p> : !!history.data && !!catalog.data && <form className="form-stack" onSubmit={e => {
          e.preventDefault(); const form = e.currentTarget, f = Object.fromEntries(new FormData(form))
          void action.run(async () => { await api('/don-doi-tac', 'POST', { ...f, tinhThanhId: Number(f.tinhThanhId) }); form.reset(); history.reload() }, 'Đã gửi hồ sơ.')
        }}>
          <ApplicationFields catalog={catalog.data} email={profile.email} />
          <button className="button primary" disabled={action.busy}>Gửi hồ sơ</button>
        </form>}
      <Feedback error={action.error} message={action.message} />
    </section><section className="surface"><div className="section-heading"><h2>Lịch sử xét duyệt</h2>
      <button className="button outline" disabled={action.busy} onClick={() => void action.run(async () => { history.reload(); await refresh() }, '')}>Cập nhật</button></div>
      <LoadState {...history} retry={history.reload} />{history.data?.length === 0 && <Empty title="Bạn chưa gửi hồ sơ." />}
      {history.data?.map(x => <div className="record" key={x.donId}><div className="inline"><strong>{x.ten}</strong><Status value={x.trangThai} /></div>{x.lyDo && <p>{x.lyDo}</p>}</div>)}
    </section></div>
  </>
}

function ApplicationFields({ catalog, email, admin }: { catalog: Catalog; email?: string; admin?: boolean }) {
  const contact = <>
    <label>Tên đơn vị<input name="ten" maxLength={160} required /></label>
    <label>Tỉnh, thành<select name="tinhThanhId" required defaultValue=""><option value="">Chọn địa bàn</option>
      {catalog.tinhThanh.map(x => <option key={x.tinhThanhId} value={x.tinhThanhId}>{x.ten}</option>)}</select></label>
    <label>Email liên hệ<input name="email" type="email" maxLength={254} defaultValue={email} required /></label>
    <label>Điện thoại<input name="dienThoai" type="tel" minLength={6} maxLength={24} required /></label>
  </>
  return <>
    {admin ? <div className="form-grid">{contact}</div> : contact}
    <label>Địa chỉ<input name="diaChi" maxLength={250} required /></label>
    <label>Giới thiệu và hoạt động dự kiến{admin && ' (20–1.000 ký tự)'}<textarea name="moTa" rows={4} minLength={20} maxLength={1000} required /></label>
  </>
}

type Applicant = {
  nguoiDungId: number; hoTen: string; email?: string
  trangThai: 'HOP_LE' | 'CHO_DUYET' | 'CHUA_XAC_MINH' | 'DOI_TAC'
}

function ApplicantStatus({ value }: { value: Applicant['trangThai'] }) {
  if (value === 'CHO_DUYET') return <Status value={value} />
  if (value === 'HOP_LE') return <span className="admin-status is-active">Đủ điều kiện</span>
  return <span className="admin-status is-inactive">{value === 'DOI_TAC' ? 'Đã là đối tác' : 'Chưa xác minh'}</span>
}

function NewApplicationDialog({ action, close, created }: {
  action: ReturnType<typeof useAction>; close: () => void; created: () => void
}) {
  const [query, setQuery] = useState(''), [page, setPage] = useState(1)
  const [member, selectMember] = useState<Applicant>()
  const members = useResource<Page<Applicant>>(member ? null : '/quan-tri/don-doi-tac/thanh-vien' + qs({ q: query.trim(), trang: page }))
  const catalog = useResource<Catalog>('/di-san/danh-muc')

  function submit(form: HTMLFormElement) {
    if (!member || member.trangThai !== 'HOP_LE' || action.busy) return
    const data = new FormData(form)
    const field = (name: string) => String(data.get(name) ?? '').trim()
    const hoSo = { ten: field('ten'), tinhThanhId: Number(field('tinhThanhId')), email: field('email'),
      dienThoai: field('dienThoai'), diaChi: field('diaChi'), moTa: field('moTa') }
    void action.run(async () => {
      if (!hoSo.ten || !hoSo.diaChi) throw Error('Nhập tên đơn vị và địa chỉ.')
      if (!/^[+0-9(). -]{6,24}$/.test(hoSo.dienThoai) || hoSo.dienThoai.replace(/\D/g, '').length < 6)
        throw Error('Điện thoại cần ít nhất 6 chữ số. Chỉ dùng chữ số, khoảng trắng và các dấu + ( ) . -')
      if (hoSo.moTa.length < 20) throw Error('Giới thiệu cần ít nhất 20 ký tự sau khi bỏ khoảng trắng hai đầu.')
      await api('/quan-tri/don-doi-tac', 'POST', { nguoiDungId: member.nguoiDungId, hoSo, daCoSuDongY: data.has('dongY') })
      created()
    }, `Đã thêm hồ sơ “${hoSo.ten}” cho ${member.hoTen} vào danh sách chờ duyệt.`)
  }

  return <AdminDialog wide busy={action.busy} label="Thêm hồ sơ đối tác" close={close}>
    <div className="admin-section-heading"><div><h2>Thêm hồ sơ đối tác</h2>
      <p>{member ? 'Hồ sơ sẽ chờ xét duyệt, chưa tạo đơn vị hay cấp quyền đối tác.' : 'Chọn thành viên đang hoạt động, đã xác minh email và chưa có quyền đối tác hoặc đơn chờ duyệt.'}</p></div>
      <button type="button" className="button quiet" disabled={action.busy} onClick={close}>Đóng</button></div>
    {!member ? <>
      <AdminSearch placeholder="Tìm thành viên theo tên, email hoặc mã tài khoản" value={query} change={q => { setQuery(q); setPage(1) }} />
      <LoadState {...members} retry={members.reload} />
      {members.data?.muc.length === 0 && <p className="admin-empty-copy">Không tìm thấy thành viên phù hợp.</p>}
      {page === 1 && !!members.data?.muc.length && !members.data.muc.some(m => m.trangThai === 'HOP_LE') &&
        <p className="admin-note" role="status">{query.trim() ? 'Không có thành viên đủ điều kiện trong kết quả tìm kiếm.' : 'Chưa có thành viên đủ điều kiện. Thành viên chưa xác minh email cần xác minh và đăng nhập lại trước khi lập hồ sơ.'}</p>}
      {!!members.data?.muc.length && <table className="admin-responsive-table adm-grid">
        <thead><tr><th>Thành viên</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
        <tbody>{members.data.muc.map(m => <tr key={m.nguoiDungId}>
          <td><div className="admin-identity"><strong>{m.hoTen}</strong><small>#{m.nguoiDungId} · {m.email || 'Chưa có email'}</small></div></td>
          <td data-label="Trạng thái"><ApplicantStatus value={m.trangThai} /></td>
          <td data-label="Thao tác"><button type="button" className="button outline" disabled={m.trangThai !== 'HOP_LE'}
            aria-label={`Chọn ${m.hoTen} #${m.nguoiDungId}`} onClick={() => selectMember(m)}>Chọn</button></td>
        </tr>)}</tbody></table>}
      {members.data && <Pager page={page} total={members.data.tong} size={members.data.kichThuoc} change={setPage} label="Phân trang thành viên" />}
    </> : <form className="form-stack" onSubmit={e => { e.preventDefault(); submit(e.currentTarget) }}>
      <div className="admin-record-summary"><div className="admin-identity"><strong>{member.hoTen}</strong>
        <small>#{member.nguoiDungId} · {member.email}</small></div><ApplicantStatus value={member.trangThai} />
        <button type="button" className="button outline" disabled={action.busy} onClick={() => { action.clearError(); selectMember(undefined) }}>Chọn lại</button></div>
      <LoadState {...catalog} retry={catalog.reload} />
      {catalog.data && <>
        <ApplicationFields admin catalog={catalog.data} email={member.email} />
        <label className="check"><input type="checkbox" name="dongY" required />Tôi xác nhận thành viên đã đồng ý cho tôi lập hồ sơ này thay họ.</label>
        <Feedback error={action.error} />
        <div className="adm-dialog-actions"><button type="button" className="button outline" disabled={action.busy} onClick={close}>Hủy</button>
          <button className="button primary" disabled={action.busy}>{action.busy ? 'Đang tạo…' : 'Tạo hồ sơ chờ duyệt'}</button></div>
      </>}
    </form>}
  </AdminDialog>
}

export function PartnerApprovalPage() {
  const [page, setPage] = useState(1), action = useAction()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [selected, select] = useState<AdminApplication>()
  const [adding, setAdding] = useState(false)
  const options: StateKey[] = ['', 'CHO_DUYET', 'DA_DUYET', 'TU_CHOI']
  const status = options.find(x=>x===params.get('trangThai')) ?? ''
  const counts = useResource<StateCount[]>('/quan-tri/trang-thai')
  const list = useResource<Page<AdminApplication>>('/quan-tri/don-doi-tac' + qs({ trang: page, trangThai: status, q: query.trim(), pageInfo: 'true' }))
  function refresh() { list.reload(); counts.reload() }
  function change(s:StateKey) { setPage(1);setParams(s?{trangThai:s}:{},{replace:true}) }
  function decide(id: number, approved: boolean, form: HTMLFormElement | null) {
    if (!form || action.busy) return
    const reason = String(new FormData(form).get('reason') ?? '').trim()
    if ((approved || reason) && !window.confirm(`${approved ? 'Duyệt và cấp quyền quản lý' : 'Từ chối hồ sơ'} “${selected?.ten}”?`)) return
    void action.run(async () => {
      if (!approved && !reason) throw new Error('Nhập lý do từ chối.')
      await api('/quan-tri/don-doi-tac/' + id, 'PUT', { duyet: approved, lyDo: approved ? null : reason })
      if (status && page>1 && list.data?.muc.length===1) setPage(page-1)
      select(undefined);refresh()
    }, approved ? 'Đã duyệt hồ sơ và cấp quyền đối tác.' : 'Đã từ chối hồ sơ.')
  }
  const x=selected
  return <section className="admin-page admin-applications"><PageTitle eyebrow="QUAN HỆ ĐỐI TÁC" title="Hồ sơ đối tác" text="Đối chiếu thông tin liên hệ và đề xuất hoạt động trước khi xét duyệt.">
      <div className="inline">
        <button type="button" className="button primary" disabled={action.busy} onClick={() => { action.clearError(); setAdding(true) }}><Plus size={16}/> Thêm hồ sơ đối tác</button>
        <Link className="button outline" to="/quan-tri/don-vi?tao=1"><Building2 size={16}/> Tạo đơn vị trực tiếp</Link>
        <button type="button" className="button outline" disabled={list.loading || action.busy} onClick={refresh}><RefreshCw size={15}/> Làm mới</button>
      </div></PageTitle>
    <StateBar counts={counts.data?.filter(c=>c.nhom==='doi-tac')} options={options} value={status} change={change}/>
    {counts.error && <LoadState error={counts.error} retry={counts.reload}/>}
    <Feedback message={action.message}/>
    <section className="surface admin-panel adm-list">
      <div className="adm-list-head"><h2>Đơn đăng ký {list.data && <span className="admin-count">{list.data.tong}</span>}</h2>
        <AdminSearch placeholder="Tìm đơn vị, người gửi, liên hệ, tỉnh thành" value={query} change={s=>{setQuery(s);setPage(1)}}/>
        {(query||status) && <button className="button quiet" onClick={()=>{setQuery('');change('')}}>Xóa bộ lọc</button>}</div>
      <LoadState {...list} retry={refresh}/>
      {list.data?.tong===0 && <Empty title="Không có hồ sơ phù hợp."/>}
      {!!list.data?.muc.length && <table className="admin-responsive-table adm-grid adm-applications"><thead><tr><th>Đơn vị đăng ký</th><th>Người gửi</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
        <tbody>{list.data.muc.map(d=><tr key={d.donId}><td><div className="adm-item"><span className="adm-thumb is-task"><Building2 size={21}/></span><div><strong>{d.ten}</strong><small>#{d.donId} · {d.tinhThanh}</small></div></div></td>
          <td data-label="Người gửi"><div>{d.nguoiGui}<small>{vnDateTime(d.taoLucUtc)}</small></div></td>
          <td data-label="Trạng thái"><Status value={d.trangThai}/></td><td data-label="Thao tác"><button className="button outline" onClick={()=>{action.clearError();select(d)}}>Xem hồ sơ</button></td></tr>)}</tbody></table>}
      {list.data && <Pager page={page} total={list.data.tong} size={30} change={setPage} label="Phân trang hồ sơ"/>}
    </section>
    {adding && <NewApplicationDialog action={action} close={() => setAdding(false)} created={() => {
      setAdding(false); setQuery(''); change('CHO_DUYET'); refresh()
    }} />}
    {x && <AdminDialog wide busy={action.busy} label="Chi tiết hồ sơ" close={()=>select(undefined)}>
      <div className="admin-section-heading"><div><p className="eyebrow">{x.tinhThanh} · HỒ SƠ #{x.donId}</p><h2>{x.ten}</h2></div><button className="button quiet" disabled={action.busy} onClick={()=>select(undefined)}>Đóng</button></div>
      <Status value={x.trangThai}/><Feedback error={action.error}/>
      <p className="admin-application-note">{x.moTa}</p><dl className="admin-contact-grid">
        <div><dt><MapPin size={15}/> Địa chỉ</dt><dd>{x.diaChi}</dd></div><div><dt><UserRound size={15}/> Người gửi</dt><dd>{x.nguoiGui}</dd></div>
        <div><dt><Mail size={15}/> Email</dt><dd>{x.email}</dd></div><div><dt><Phone size={15}/> Điện thoại</dt><dd>{x.dienThoai}</dd></div></dl>{x.lyDo && <p className="admin-application-note"><strong>Lý do xử lý:</strong> {x.lyDo}</p>}
      {x.trangThai === 'CHO_DUYET' && <form className="form-stack" onSubmit={e => e.preventDefault()}>
        <p className="admin-review-impact"><CheckCheck size={17}/> Duyệt hồ sơ sẽ tạo đơn vị và cấp quyền quản lý cho người gửi. Chọn nút tương ứng để xác nhận quyết định.</p><label>Lý do từ chối<input name="reason" maxLength={500} /></label><div className="inline">
        <button type="button" className="button primary" disabled={action.busy} onClick={e => decide(x.donId, true, e.currentTarget.form)}>Duyệt và cấp quyền</button>
        <button type="button" className="button outline" disabled={action.busy} onClick={e => decide(x.donId, false, e.currentTarget.form)}>Từ chối</button></div></form>}
    </AdminDialog>}
  </section>
}
