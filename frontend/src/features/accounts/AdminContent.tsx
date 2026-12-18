import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, ClipboardList, Compass, Eye, EyeOff, Landmark, ListChecks, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { AdminHeritageEditor } from './AdminHeritageEditor'
import { AdminExperienceEditor } from './AdminExperienceEditor'
import { MissionForm } from './MissionForm'
import type { Mission } from './MissionStudio'
import { api, qs } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Pager } from '../../shared/Pager'
import { Cover, Empty, Feedback, LoadState, PageTitle, ProtectedPhoto, Status } from '../../shared/ui'
import type { Experience, Heritage, Page } from '../../shared/types'
import { ExperienceInspection, PreviewFile } from '../experiences/ExperienceInspection'
import { experienceIllustration } from '../experiences/experienceMedia'
import { fold } from './adminSearch'
import { AdminDialog, AdminSearch, StateBar, type StateCount, type StateKey } from './AdminList'

type Place = Heritage & { trangThai: string; phienBan: string }
type Activity = Experience & { trangThai: string; phienBan: string; tenDiSan: string; anhDiSan?: string; doiTacHoatDong: boolean; diSanCongKhai: boolean }
const tabs = {
  'di-san': { name: 'Di sản', icon: Landmark, states: ['', 'CONG_KHAI', 'NHAP', 'AN'], hint: 'Tìm theo tên di sản' },
  'trai-nghiem': { name: 'Trải nghiệm', icon: Compass, states: ['', 'CHO_DUYET', 'CONG_KHAI', 'NHAP', 'AN'], hint: 'Tìm trải nghiệm, đối tác, di sản' },
  'nhiem-vu': { name: 'Nhiệm vụ', icon: ListChecks, states: ['', 'CONG_KHAI', 'AN'], hint: 'Tìm tên, mô tả nhiệm vụ' },
} as const
type Tab = keyof typeof tabs
type Row = { id: number; name: string; detail: string; state: string; link?: string; place?: Place; activity?: Activity; mission?: Mission }

function Thumbnail({ row }: { row: Row }) {
  const item = row.place ?? row.activity
  if (!item) return <span className="adm-thumb is-task"><ClipboardList size={22}/></span>
  const path = item.anhBiaPath && !item.anhBiaPath.startsWith('demo/') ? item.anhBiaPath : experienceIllustration(item.slug)?.src
  if (!path && row.activity?.anhDiSan?.startsWith('/images/')) return <span className="adm-thumb" title="Ảnh di sản liên quan"><Cover slug="" path={row.activity.anhDiSan} alt="Ảnh di sản liên quan"/></span>
  return <span className="adm-thumb">{path?.startsWith('users/') && row.state !== 'CONG_KHAI'
    ? row.activity ? <PreviewFile base={'/quan-tri/trai-nghiem/'+row.id} path={path} title=""/> : <ProtectedPhoto path={path} alt=""/>
    : <Cover slug={item.slug} path={path} alt=""/>}</span>
}

export function AdminContent() {
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const tab = (Object.keys(tabs) as Tab[]).find(t => t === params.get('loai')) ?? 'di-san'
  const current = tabs[tab]
  const states: StateKey[] = [...current.states]
  const status = states.find(s => s === params.get('trangThai')) ?? ''
  const counts = useResource<StateCount[]>('/quan-tri/trang-thai')
  function filter(next: Tab, state = '') {
    setParams(state ? { loai: next, trangThai: state } : { loai: next })
  }
  return <section className="admin-page admin-content">
    <PageTitle eyebrow="NỘI DUNG & CỘNG ĐỒNG" title="Quản trị nội dung" text="Kiểm tra hồ sơ và quản lý nội dung hiển thị trên website.">
      <button className="button primary" onClick={()=>setCreating(true)}><Plus size={17}/>Thêm {current.name.toLowerCase()}</button>
    </PageTitle>
    <nav className="admin-tabs" aria-label="Loại nội dung">{(Object.keys(tabs) as Tab[]).map(t => {
      const {icon:Icon,name} = tabs[t]
      return <button type="button" key={t} aria-pressed={t===tab} className={t===tab?'active':''} onClick={()=>filter(t)}><Icon size={17}/>{name}</button>
    })}</nav>
    <StateBar counts={counts.data?.filter(x=>x.nhom===tab)} options={states} value={status} change={s=>filter(tab,s)}/>
    {counts.error && <LoadState error={counts.error} retry={counts.reload}/>}
    <ContentList key={tab} tab={tab} creating={creating} cancelCreate={()=>setCreating(false)} status={status} reset={()=>filter(tab)} refreshCounts={counts.reload}/>
  </section>
}

function ContentList({tab,status,reset,refreshCounts,creating,cancelCreate}:{tab:Tab;status:string;reset:()=>void;refreshCounts:()=>void;creating:boolean;cancelCreate:()=>void}) {
  const [editing,edit]=useState<Row>()
  const [removing,remove]=useState<Row>()
  const [notice,notify]=useState<{text:string;link?:string;label?:string}>()
  const [saving,setSaving]=useState(false)
  function close(){edit(undefined);cancelCreate()}
  const [search,setSearch]=useState('')
  const [position,setPosition]=useState({status,page:1})
  const page=position.status===status ? position.page : 1
  const setPage=(page:number)=>setPosition({status,page})
  const [preview,inspect]=useState<number>()
  const [decision,confirm]=useState<Row>()
  const action=useAction()
  const base='/quan-tri/'+tab
  const params={trang:page,q:search.trim(),trangThai:status}
  const places=useResource<Page<Place>>(tab==='di-san'?base+qs(params):null)
  const activities=useResource<Page<Activity>>(tab==='trai-nghiem'?base+qs({...params,pageInfo:'true'}):null)
  const missions=useResource<Mission[]>(tab==='nhiem-vu'?base:null)
  const list=tab==='di-san'?places:tab==='trai-nghiem'?activities:missions
  const filtered=missions.data?.filter(m=>(!status||m.congKhai===(status==='CONG_KHAI')) && fold(m.ten+' '+m.moTa).includes(fold(search)))
  const size=places.data?.kichThuoc ?? activities.data?.kichThuoc ?? 30
  const total=places.data?.tong ?? activities.data?.tong ?? filtered?.length
  const rows:Row[]=places.data?.muc.map(p=>({id:p.diSanId,name:p.ten,detail:p.diaChi,state:p.trangThai,place:p,
    link:'/kiem-duyet/di-san'+qs({id:p.diSanId,q:p.ten})})) ?? activities.data?.muc.map(e=>({id:e.traiNghiemId,name:e.ten,
      detail:[e.tenDoiTac,e.tenDiSan,e.thoiLuongPhut+' phút'].filter(Boolean).join(' · '),state:e.trangThai,activity:e})) ??
    filtered?.slice((page-1)*size,page*size).map(m=>({mission:m,id:m.nhiemVuId,name:m.ten,detail:m.moTa,state:m.congKhai?'CONG_KHAI':'AN',link:'/quan-tri/nhiem-vu?id='+m.nhiemVuId})) ?? []
  function refresh(){list.reload();refreshCounts()}
  function clear(){setSearch('');setPage(1);reset()}
  function saved(id?:number,quiz?:boolean) {
    const name=tabs[tab].name.toLowerCase()
    const text=creating?`Đã thêm ${name}${tab==='di-san'?' ở dạng bản nháp':tab==='nhiem-vu'?' ở trạng thái ẩn':''}.`:`Đã cập nhật ${name}.`
    notify(tab==='nhiem-vu' && quiz ? {text,link:'/quan-tri/nhiem-vu?id='+id,label:'Quản lý câu hỏi'} :
      tab==='di-san'?{text,link:'/kiem-duyet/di-san?id='+id,label:'Giờ tham quan, ảnh và tư liệu'}:{text})
    if (creating || status) clear()
    refresh();close()
  }
  function destroy(row:Row){
    void action.run(async()=>{
      const phienBan=row.place?.phienBan ?? row.activity?.phienBan ?? row.mission?.phienBan
      if (!phienBan) throw Error('Vui lòng tải lại danh sách trước khi xóa.')
      await api(base+'/'+row.id+qs({phienBan}),'DELETE')
      if (rows.length===1 && page>1) setPage(page-1)
      remove(undefined);refresh();notify({text:`Đã xóa “${row.name}”.`})
    },'')
  }
  function save(row:Row) {
    if(action.busy)return
    const publish=row.state!=='CONG_KHAI'
    void action.run(async()=>{
      if(row.place) await api(base+'/'+row.id,'PUT',{...row.place,trangThai:publish?'CONG_KHAI':'AN'})
      else await api(`${base}/${row.id}/cong-khai`,'PUT',row.activity ? {congKhai:publish,trangThaiCu:row.state,phienBan:row.activity.phienBan} : {congKhai:publish})
      if(status && rows.length===1 && page>1)setPage(page-1)
      refresh();confirm(undefined);notify({text:`${publish?'Đã công khai':'Đã ẩn'} “${row.name}”.`})
    },'')
  }
  return <section className="surface admin-panel adm-list">
    <div className="adm-list-head"><h2>Danh sách {tabs[tab].name.toLowerCase()} {total!=null && <span className="admin-count">{total}</span>}</h2>
      <AdminSearch placeholder={tabs[tab].hint} value={search} change={s=>{setSearch(s);setPage(1)}}/>
      {(search||status) && <button type="button" className="button quiet" onClick={clear}>Xóa bộ lọc</button>}
      <button className="button outline" type="button" onClick={refresh} aria-label="Làm mới" title="Làm mới" disabled={list.loading}><RefreshCw size={16}/></button>
    </div>
    <LoadState {...list} retry={refresh}/>
    {notice && <div role="status" className="feedback success adm-saved">{notice.text} {notice.link && <Link to={notice.link}>{notice.label} ↗</Link>}<button className="button quiet" onClick={()=>notify(undefined)}>Đóng</button></div>}
    {total===0 && <Empty title="Không có nội dung phù hợp.">{(search||status) && <button className="button quiet" onClick={clear}>Xem tất cả</button>}</Empty>}
    {!!rows.length && <table className="admin-responsive-table adm-grid"><thead><tr><th>{tabs[tab].name}</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{rows.map(row=>{
        const e=row.activity, hide=row.state==='CONG_KHAI'
        const blocked=e && !hide && (!e.doiTacHoatDong || !e.diSanCongKhai)
        return <tr key={row.id}><td><div className="adm-item"><Thumbnail row={row}/><div><strong>{row.name}</strong><small>#{row.id} · {row.detail}</small>
          {row.link ? <Link className="adm-detail" to={row.link}>{row.place?'Hồ sơ đầy đủ':'Mở trình soạn'} <ArrowUpRight size={13}/></Link> :
            <button type="button" className="adm-detail" onClick={()=>inspect(row.id)}><Eye size={14}/>Xem trước</button>}
          {blocked && <small className="adm-warning">{!e.doiTacHoatDong?'Đối tác ngừng hoạt động':'Di sản chưa công khai'}</small>}</div></div></td>
          <td data-label="Trạng thái"><Status value={row.state}/></td>
          <td data-label="Thao tác"><div className="adm-row-actions">
            {!(e && row.state==='NHAP') && <button className={'button '+(hide?'quiet':'primary')} disabled={blocked||action.busy} onClick={()=>{action.clearError();confirm(row)}}>
              {hide?<><EyeOff size={15}/>Ẩn</>:row.state==='CHO_DUYET'?'Duyệt':'Công khai'}</button>}
            <button className="button outline" onClick={()=>edit(row)}><Pencil size={14}/>Sửa</button>
            <button className="button outline admin-danger" onClick={()=>{action.clearError();remove(row)}}><Trash2 size={14}/>Xóa</button>
          </div></td></tr>
      })}</tbody></table>}
    {total!=null && <Pager page={page} total={total} size={size} change={setPage} label="Phân trang nội dung"/>}
    {preview && <AdminDialog label="Xem trước và đánh giá" wide close={()=>inspect(undefined)}><ExperienceInspection id={preview} onClose={()=>inspect(undefined)}/></AdminDialog>}
    {(creating || editing) && (tab==='di-san' ? <AdminHeritageEditor id={editing?.id} close={close} saved={saved}/> :
      tab==='trai-nghiem' ? <AdminExperienceEditor id={editing?.id} close={close} saved={()=>saved()}/> :
      <AdminDialog label={creating?'Thêm nhiệm vụ':'Sửa nhiệm vụ'} wide busy={saving} close={close}>
        <MissionForm row={editing?.mission} saved={saved} cancel={close} setBusy={setSaving}/>
        {editing?.mission?.loai==='QUIZ' && <Link className="adm-detail" to={editing.link!}>Quản lý câu hỏi <ArrowUpRight size={14}/></Link>}
      </AdminDialog>)}
    {removing && <AdminDialog label="Xác nhận xóa" busy={action.busy} close={()=>remove(undefined)}>
      <h2>Xóa {tabs[tab].name.toLowerCase()}?</h2>
      <p>Bạn sắp xóa vĩnh viễn <strong>“{removing.name}”</strong>. Không thể hoàn tác thao tác này.</p>
      <p className="admin-note">Chỉ xóa được nội dung không có dữ liệu phụ thuộc. Nếu chỉ muốn ngừng hiển thị, hãy chọn Ẩn.</p>
      <Feedback error={action.error}/>
      <div className="adm-dialog-actions"><button className="button outline" disabled={action.busy} onClick={()=>{remove(undefined);if(action.error)refresh()}}>Hủy</button>
        <button className="button adm-delete" disabled={action.busy} onClick={()=>destroy(removing)}>Xác nhận xóa</button></div>
    </AdminDialog>}
    {decision && <AdminDialog label="Xác nhận hiển thị" close={()=>confirm(undefined)} busy={action.busy}>
      <h2>{decision.state==='CONG_KHAI'?'Ẩn nội dung?':'Công khai nội dung?'}</h2>
      <p><strong>{decision.name}</strong> {decision.state==='CONG_KHAI'?'sẽ không còn hiển thị cho khách truy cập. Dữ liệu vẫn được giữ lại.':'sẽ hiển thị cho khách truy cập.'}</p>
      <Feedback error={action.error}/><div className="adm-dialog-actions"><button className="button outline" disabled={action.busy} onClick={()=>{confirm(undefined);if(action.error)refresh()}}>Hủy</button>
        <button className="button primary" disabled={action.busy} onClick={()=>save(decision)}>Xác nhận {decision.state==='CONG_KHAI'?'ẩn':'công khai'}</button></div>
    </AdminDialog>}
  </section>
}
