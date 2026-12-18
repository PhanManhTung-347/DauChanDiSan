import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import type { Experience, Heritage, Page } from '../../shared/types'
import { Empty, Feedback, LoadState, PageTitle, Status } from '../../shared/ui'
import { useAction, useResource } from '../../shared/hooks'
import { ExperienceInspection } from '../experiences/ExperienceInspection'
import { ArrowRight } from 'lucide-react'

type Item = (Heritage & { trangThai: string; banKinhCheckInM: number; saiSoGpsToiDaM: number })
type Mission = { nhiemVuId: number; ten: string; congKhai: boolean; moTa: string }
export function AdminContent() {
  const [tab, setTab] = useState('places')
  const [inspection,setInspection] = useState<number>()
  const [page,setPage]=useState(1)
  const [q,search]=useState(''), [status,filter]=useState('')
  const params=new URLSearchParams({trang:String(page),q,trangThai:status})
  const places = useResource<Page<Item>>(tab === 'places' ? '/quan-tri/di-san?'+params : null)
  const experiences = useResource<Experience[]>(tab === 'activities' ? '/quan-tri/trai-nghiem?'+params : null)
  const missions = useResource<Mission[]>(tab === 'missions' ? '/quan-tri/nhiem-vu' : null)
  const action = useAction()
  const total = tab==='places' ? places.data?.tong : tab==='activities' ? experiences.data?.length : missions.data?.length
  const title = tab==='places' ? 'Danh sách di sản' : tab==='activities' ? 'Danh sách trải nghiệm' : 'Danh sách nhiệm vụ'
  return <div className="workspace admin-page admin-content"><PageTitle eyebrow="QUẢN TRỊ HỆ THỐNG" title="Quản trị nội dung" text="Kiểm tra và quản lý trạng thái hiển thị của di sản, trải nghiệm và nhiệm vụ." />
    <nav className="admin-tabs" aria-label="Loại nội dung">{[['places','Di sản'],['activities','Trải nghiệm'],['missions','Nhiệm vụ']].map(([id, label]) =>
      <button type="button" aria-pressed={tab===id} className={tab === id ? 'active' : ''} key={id} onClick={() => {setPage(1);filter('');search('');setInspection(undefined);setTab(id)}}>{label}</button>)}</nav>
    <Feedback error={action.error} message={action.message} />
    <section className="surface admin-panel" aria-labelledby="content-list-title">
      <div className="admin-section-heading"><div><h2 id="content-list-title">{title}</h2><p>{tab==='missions'?'Bật hoặc ẩn nhiệm vụ đã được soạn trong hệ thống.':'Tìm nội dung, kiểm tra trạng thái trước khi công khai hoặc ẩn.'}</p></div>
        {total!=null && <span className="admin-count">{total} {tab==='activities'?'trong trang':'nội dung'}</span>}</div>
      {tab!=='missions' ? <div className="admin-toolbar"><label className="admin-search">Tìm theo tên<input type="search" placeholder={tab==='places'?'Nhập tên di sản…':'Nhập tên trải nghiệm…'} value={q} onChange={e=>{search(e.target.value);setPage(1)}}/></label>
        <label>Trạng thái<select value={status} onChange={e=>{filter(e.target.value);setPage(1)}}><option value="">Tất cả trạng thái</option>
          <option value="NHAP">Nháp</option><option value="CONG_KHAI">Công khai</option><option value="AN">Ẩn</option>
          {tab==='activities' && <option value="CHO_DUYET">Chờ duyệt</option>}</select></label>
        {(q||status) && <button type="button" className="button quiet" onClick={()=>{search('');filter('');setPage(1)}}>Xóa bộ lọc</button>}</div>
        : <div className="admin-note">Cần sửa câu hỏi hoặc nội dung nhiệm vụ? <Link to="/quan-tri/nhiem-vu">Mở trình soạn nhiệm vụ <ArrowRight size={15} aria-hidden="true"/></Link></div>}
      {tab === 'places' && <><LoadState {...places} retry={places.reload} />{places.data?.muc.map(p => <div className="queue-row" key={p.diSanId}><span><strong>{p.ten}</strong><small>{p.diaChi}</small></span>
        <div className="inline"><Status value={p.trangThai} /><button className="button outline" disabled={action.busy} onClick={() => void action.run(async () => {
          await api('/quan-tri/di-san/' + p.diSanId, 'PUT', { ...p, trangThai: p.trangThai === 'CONG_KHAI' ? 'AN' : 'CONG_KHAI' });places.reload()
        })}>{p.trangThai === 'CONG_KHAI' ? 'Ẩn' : 'Công khai'}</button></div></div>)}{places.data?.tong === 0 && <Empty title="Chưa có địa điểm." />}</>}
      {tab === 'activities' && <><LoadState {...experiences} retry={experiences.reload} />{experiences.data?.map(e => <div className="queue-row" key={e.traiNghiemId}><span><strong>{e.ten}</strong><small>{e.thoiLuongPhut} phút</small></span>
        <div className="inline"><Status value={e.trangThai ?? 'NHAP'} /><button className="button quiet" type="button" aria-expanded={inspection===e.traiNghiemId} onClick={()=>setInspection(inspection===e.traiNghiemId?undefined:e.traiNghiemId)}>Xem trước &amp; đánh giá</button>{['CHO_DUYET','CONG_KHAI','AN'].includes(e.trangThai ?? '') && <button className="button outline" disabled={action.busy} onClick={() => void action.run(async () => {
          await api(`/quan-tri/trai-nghiem/${e.traiNghiemId}/cong-khai`, 'PUT', { congKhai: e.trangThai !== 'CONG_KHAI' });experiences.reload()
        })}>{e.trangThai === 'CONG_KHAI' ? 'Ẩn' : 'Duyệt công khai'}</button>}</div></div>)}{experiences.data?.length === 0 && <Empty title="Chưa có trải nghiệm." />}</>}
      {tab === 'missions' && <><LoadState {...missions} retry={missions.reload} />{missions.data?.map(m => <div className="queue-row" key={m.nhiemVuId}><span><strong>{m.ten}</strong><small>{m.moTa}</small></span>
        <div className="inline"><Status value={m.congKhai ? 'CONG_KHAI' : 'AN'} /><button className="button outline" disabled={action.busy} onClick={() => void action.run(async () => {
          await api(`/quan-tri/nhiem-vu/${m.nhiemVuId}/cong-khai`, 'PUT', { congKhai: !m.congKhai });missions.reload()
        })}>{m.congKhai ? 'Ẩn' : 'Công khai'}</button></div></div>)}{missions.data?.length === 0 && <Empty title="Chưa có nhiệm vụ." />}</>}
      {tab!=='missions' && <nav className="admin-pagination" aria-label="Phân trang nội dung"><span className="admin-result-count">{title}</span><div><button className="button outline" type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Trang trước</button>
        <span role="status">Trang {page}{tab==='places' && places.data && places.data.tong>0 ? ' / '+Math.ceil(places.data.tong/30) : ''}</span><button className="button outline" type="button" disabled={tab==='places' ? page*30>=(places.data?.tong??0) : (experiences.data?.length??0)<30} onClick={()=>setPage(page+1)}>Trang sau</button></div></nav>}
    </section>
    {tab==='activities' && inspection && <ExperienceInspection key={inspection} id={inspection} onClose={()=>setInspection(undefined)}/>}
    <nav className="admin-related" aria-label="Phân quyền quản trị nội dung"><Link to="/quan-tri/tai-khoan">Tài khoản và quyền kiểm duyệt <ArrowRight size={15} aria-hidden="true"/></Link></nav>
  </div>
}
