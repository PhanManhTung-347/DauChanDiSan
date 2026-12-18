import { useState } from 'react'
import { ServiceCatalog } from './ServiceCatalog'
import { Link, useSearchParams } from 'react-router-dom'
import { api, qs } from '../../shared/api'
import { numberOrNull, today } from '../../shared/format'
import { EditorForm } from '../../shared/EditorForm'
import { useResource } from '../../shared/hooks'
import { LoadState, PageTitle, Status } from '../../shared/ui'
import { ArrowRight, Pencil, Plus } from 'lucide-react'
import { Cover } from '../../shared/ui'
import { Pager } from '../../shared/Pager'
import { AdminSearch } from './AdminList'
import { fold } from './adminSearch'
import type { Catalog, Page } from '../../shared/types'

function serviceSlug(name:string, rows:Service[]) {
  const root=fold(name).replace(/[^a-z0-9]+/g,'-').slice(0,145).replace(/^-|-$/g,'') || 'dich-vu'
  const used=new Set(['bo-loc',...rows.map(x=>x.slug)])
  let slug=root
  for(let n=2;used.has(slug);n++) slug=`${root}-${n}`
  return slug
}

type PickerRow = { id:number; name:string; detail?:string; status:string; image?:string }
function DirectoryPicker({title, subject, addLabel, rows, statuses, selected, onSelect}: {
  title:string; subject:string; addLabel:string; rows?:PickerRow[]; statuses:Record<string,string>; selected:number; onSelect:(id:number)=>void
}) {
  const [query,setQuery]=useState(''), [status,setStatus]=useState('')
  const [page,setPage]=useState(1)
  const matches=rows?.filter(x=>(!status || x.status===status) && fold(`${x.name} ${x.detail??''}`).includes(fold(query)))
  const size=5, current=Math.min(page,Math.ceil((matches?.length||1)/size))
  function open(id:number){
    onSelect(id)
    requestAnimationFrame(()=>document.querySelector('.adm-picker + *')?.scrollIntoView({block:'start'}))
  }
  return <section className="surface admin-panel adm-list adm-picker">
    <div className="adm-list-head"><h2>{title} {matches && <span className="admin-count">{matches.length}</span>}</h2>
      <button type="button" className="button primary" onClick={()=>open(0)}><Plus size={16}/>{addLabel.replace('＋ ','')}</button></div>
    <div className="admin-toolbar"><AdminSearch placeholder={'Tìm '+subject} value={query} change={q=>{setQuery(q);setPage(1)}}/>
      <label><span className="admin-visually-hidden">Trạng thái</span><select value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="">Tất cả trạng thái</option>{Object.entries(statuses).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
      {(query || status) && <button type="button" className="button quiet" onClick={()=>{setQuery('');setStatus('');setPage(1)}}>Xóa bộ lọc</button>}</div>
    {matches?.length===0 && <p className="admin-empty-copy">Không có {subject} phù hợp.</p>}
    {!!matches?.length && <table className="admin-responsive-table adm-grid"><thead><tr><th>Tên {subject}</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{matches.slice((current-1)*size,current*size).map(x=><tr key={x.id} className={selected===x.id?'is-selected':''}>
        <td><div className="adm-item">{x.image && <span className="adm-thumb"><Cover slug="" path={x.image} alt=""/></span>}<div><strong>{x.name}</strong><small>#{x.id} · {x.detail}</small></div></div></td>
        <td data-label="Trạng thái">{x.status==='active'||x.status==='inactive'?<span className={'admin-status is-'+x.status}>{statuses[x.status]}</span>:<Status value={x.status}/>}</td>
        <td data-label="Thao tác"><button className="button outline" onClick={()=>open(x.id)}><Pencil size={14}/>Chỉnh sửa</button></td>
      </tr>)}</tbody></table>}
    {matches && <Pager page={current} size={size} total={matches.length} change={setPage} label={'Phân trang '+subject}/>}
  </section>
}

const serviceKinds = { QUAN_AN: 'Quán ăn', KHACH_SAN: 'Khách sạn', HOMESTAY: 'Homestay' }
type ServiceKind = keyof typeof serviceKinds
type Service = { anhBiaPath?:string; dichVuId:number; ten:string; slug:string; loai:ServiceKind; tinhThanhId:number; diaChi:string; khuVuc:string|null; moTa:string|null; viDo:number|null; kinhDo:number|null; sucChuaPhong:number|null; trangThai:string }
export function DirectoryAdmin() {
  const path='/quan-tri/dich-vu'
  const list=useResource<Service[]>(path), catalog=useResource<Catalog>('/di-san/danh-muc')
  const [id,set]=useState(0), [newKind,chooseKind]=useState<ServiceKind>('QUAN_AN')
  const row=list.data?.find(s=>s.dichVuId===id), kind=row?.loai??newKind
  const provinces = catalog.data?.tinhThanh ?? []
  const activeProvince = provinces.some(x=>x.tinhThanhId===row?.tinhThanhId)
  return <section className="admin-page admin-editor-page"><PageTitle eyebrow="DANH BẠ DU LỊCH" title="Quản lý dịch vụ du lịch" text="Cập nhật hồ sơ, giá tham khảo, ảnh và danh mục món ăn hoặc loại phòng." />
    <LoadState {...list} retry={list.reload}/><LoadState {...catalog} retry={catalog.reload}/>
    <DirectoryPicker title="Danh sách dịch vụ" subject="dịch vụ" addLabel="＋ Thêm dịch vụ mới" selected={id} onSelect={set}
      rows={list.data?.map(x=>({id:x.dichVuId,name:x.ten,image:x.anhBiaPath,detail:serviceKinds[x.loai]+' · '+x.diaChi,status:x.trangThai}))} statuses={{NHAP:'Bản nháp',CONG_KHAI:'Công khai',AN:'Đang ẩn'}}/>
    {row ? <div className="admin-record-summary"><div><span className="admin-overline">ĐANG CHỈNH SỬA · #{row.dichVuId}</span><h2>{row.ten}</h2><p>{serviceKinds[row.loai]} · {provinces.find(x=>x.tinhThanhId===row.tinhThanhId)?.ten ?? 'Tỉnh thành ngừng hoạt động'}</p></div>
      <div className="admin-summary-actions"><Status value={row.trangThai}/>{row.trangThai==='CONG_KHAI' && activeProvince
        ? <Link className="text-link" to={'/luu-tru-an-uong/'+encodeURIComponent(row.slug)}>Xem trong danh bạ <ArrowRight size={15} aria-hidden="true"/></Link>
        : <small>Chưa hiển thị trong danh bạ</small>}</div></div> : !id && <section className="surface admin-panel"><div className="admin-section-heading"><div><h2>Thêm dịch vụ mới</h2><p>Chọn đúng loại trước khi nhập hồ sơ. Loại dịch vụ không thể đổi sau khi tạo.</p></div></div><label className="admin-kind-select">Loại dịch vụ<select value={newKind} onChange={e=>chooseKind(e.target.value as ServiceKind)}>
        {Object.entries(serviceKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label></section>}
    {list.data && catalog.data && (!id || row) && <div className="admin-wide-form"><EditorForm key={id} title={row?'Thông tin dịch vụ':'Thông tin dịch vụ mới'} button={row?'Lưu thông tin dịch vụ':'Tạo dịch vụ'} fields={[
      {name:'ten',label:'Tên',required:true,maxLength:200,value:row?.ten},
      {name:'tinh',label:'Tỉnh thành',required:true,value:row?.tinhThanhId,options:[...provinces.map(x=>[x.tinhThanhId,x.ten] as [number,string]),...(row&&!activeProvince?[[row.tinhThanhId,'Tỉnh thành hiện tại (ngừng hoạt động)'] as [number,string]]:[])]},
      ...(kind==='QUAN_AN'?[]:[{name:'capacity',label:'Sức chứa mỗi phòng (người)',type:'number' as const,min:1,max:30,required:true,value:row?.sucChuaPhong}]),
      {name:'diaChi',label:'Địa chỉ',required:true,maxLength:250,value:row?.diaChi},{name:'khuVuc',label:'Khu vực',maxLength:120,value:row?.khuVuc},
      {name:'viDo',label:'Vĩ độ (−90 đến 90)',type:'number',min:-90,max:90,step:'0.000001',value:row?.viDo},
      {name:'kinhDo',label:'Kinh độ (−180 đến 180)',type:'number',min:-180,max:180,step:'0.000001',value:row?.kinhDo},
      {name:'moTa',label:'Mô tả',type:'textarea',maxLength:1000,value:row?.moTa},{name:'trangThai',label:'Trạng thái',required:true,value:row?.trangThai??'NHAP',options:[['NHAP','Nháp'],['CONG_KHAI','Công khai'],['AN','Ẩn']]}
    ]} save={async f=>{
      if (!!f.viDo!==!!f.kinhDo) throw Error('Nhập cả vĩ độ và kinh độ hoặc để trống cả hai.')
      const slug=row?.slug ?? serviceSlug(f.ten,list.data??[])
      const item=await api<{dichVuId:number}>(path+(id?'/'+id:''),id?'PUT':'POST',{
        ten:f.ten,slug,loai:kind,tinhThanhId:Number(f.tinh),diaChi:f.diaChi,khuVuc:f.khuVuc||null,moTa:f.moTa||null,
        trangThai:f.trangThai,sucChuaPhong:kind==='QUAN_AN'?null:numberOrNull(f.capacity),viDo:numberOrNull(f.viDo),kinhDo:numberOrNull(f.kinhDo)})
      list.reload();set(item.dichVuId)
    }}/></div>}
    {row && <><div className="admin-section-intro"><h2>Giá &amp; nội dung danh bạ</h2><p>Giá tham khảo áp dụng theo ngày; ảnh và danh mục được quản lý riêng cho dịch vụ đang chọn.</p></div>
      <div className="admin-wide-form"><EditorForm key={'price'+id} title="Giá tham khảo theo ngày áp dụng" button="Lưu giá tham khảo" fields={[
      {name:'ngay',label:'Áp dụng từ',type:'date',required:true,value:today()},{name:'gia',label:row.loai==='QUAN_AN'?'Đồng/người/bữa':'Đồng/phòng/đêm',type:'number',min:0,max:99999999999999,required:true},{name:'nguon',label:'Nguồn giá',maxLength:300}
    ]} save={async f=>{await api(path+'/'+id+'/gia','POST',{...f,gia:Number(f.gia)})}}/></div>
      <ServiceCatalog key={id} id={id} food={kind==='QUAN_AN'} onPhotosChanged={list.reload}/></>}</section>
}

type Partner={doiTacId:number;ten:string;tinhThanhId:number;dienThoai?:string;email?:string;diaChi?:string;moTa?:string;hoatDong:boolean;anhDaiDienPath?:string}
type Member={nguoiDungId:number;hoTen:string;quyen:string;hoatDong:boolean}
export function PartnerAdmin() {
  const list=useResource<Partner[]>('/quan-tri/don-vi'), catalog=useResource<Catalog>('/di-san/danh-muc')
  const [id,set]=useState(0)
  const [params,setParams]=useSearchParams()
  const direct=params.get('tao')==='1' && !id
  const row=list.data?.find(x=>x.doiTacId===id), path='/quan-tri/doi-tac'
  const members=useResource<Member[]>(id?path+'/'+id+'/thanh-vien':null)
  return <section className="admin-page admin-editor-page"><PageTitle eyebrow="ĐỐI TÁC ĐỊA PHƯƠNG" title="Đơn vị đối tác" text="Quản lý hồ sơ đơn vị, trạng thái hoạt động và thành viên được phân công." /><LoadState {...list} retry={list.reload}/><LoadState {...catalog} retry={catalog.reload}/>
    {direct ? <div className="admin-section-heading"><p>Tạo đơn vị không tự cấp quyền cho tài khoản. Bạn có thể phân công thành viên sau khi lưu.</p><button className="button outline" onClick={()=>setParams({},{replace:true})}>Xem danh sách đơn vị</button></div> : <DirectoryPicker title="Danh sách đơn vị" subject="đơn vị" addLabel="＋ Tạo đơn vị mới" selected={id} onSelect={set}
      rows={list.data?.map(x=>({id:x.doiTacId,name:x.ten,image:x.anhDaiDienPath,detail:x.diaChi||x.email||x.dienThoai,status:x.hoatDong?'active':'inactive'}))} statuses={{active:'Đang hoạt động',inactive:'Ngừng hoạt động'}}/>}
    {row && <div className="admin-record-summary"><div><span className="admin-overline">HỒ SƠ ĐANG CHỌN · #{row.doiTacId}</span><h2>{row.ten}</h2>{row.diaChi && <p>{row.diaChi}</p>}</div>
      <span className={'admin-status '+(row.hoatDong?'is-active':'is-inactive')}>{row.hoatDong?'Đang hoạt động':'Ngừng hoạt động'}</span></div>}
    <div className="admin-wide-form"><EditorForm key={id+'-'+!!row} title={id?'Hồ sơ đơn vị':'Hồ sơ đơn vị mới'} button={id?'Lưu hồ sơ đơn vị':'Tạo đơn vị'} fields={[
      {name:'ten',label:'Tên đơn vị',required:true,value:row?.ten},{name:'tinh',label:'Tỉnh thành',required:true,value:row?.tinhThanhId,options:catalog.data?.tinhThanh.map(x=>[x.tinhThanhId,x.ten])??[]},
      {name:'email',label:'Email',value:row?.email},{name:'dienThoai',label:'Điện thoại',value:row?.dienThoai},{name:'diaChi',label:'Địa chỉ',value:row?.diaChi},{name:'moTa',label:'Mô tả',value:row?.moTa},
      {name:'active',label:'Trạng thái',options:[[1,'Hoạt động'],[0,'Ngừng hoạt động']],required:true,value:row?.hoatDong===false?0:1}
    ]} save={async f=>{const saved=await api<{doiTacId:number}>(path+(id?'/'+id:''),id?'PUT':'POST',{...f,email:f.email||null,tinhThanhId:Number(f.tinh),anhDaiDienPath:row?.anhDaiDienPath,hoatDong:f.active==='1'});list.reload();set(saved.doiTacId);if(direct)setParams({},{replace:true})}}/></div>
    {row && <><section className="surface admin-panel"><div className="admin-section-heading"><div><h2>Thành viên đơn vị</h2><p>Quyền và trạng thái áp dụng riêng trong {row.ten}.</p></div>{members.data && <span className="admin-count">{members.data.length} thành viên</span>}</div>
      <LoadState {...members} retry={members.reload}/>{members.data?.length===0 && <p className="admin-empty-copy">Chưa có thành viên. Phân công tài khoản đối tác bằng biểu mẫu bên dưới.</p>}
      {!!members.data?.length && <div className="table-wrap"><table className="admin-responsive-table"><caption className="admin-visually-hidden">Thành viên của {row.ten}</caption><thead><tr><th scope="col">Thành viên</th><th scope="col">Quyền trong đơn vị</th><th scope="col">Trạng thái</th></tr></thead><tbody>{members.data.map(m=><tr key={m.nguoiDungId}><td data-label="Thành viên"><strong>{m.hoTen}</strong><small>Mã tài khoản #{m.nguoiDungId}</small></td><td data-label="Quyền"><span className="admin-role-tag">{m.quyen==='QUAN_LY'?'Quản lý':m.quyen==='NHAN_VIEN'?'Nhân viên':m.quyen}</span></td><td data-label="Trạng thái"><span className={'admin-status '+(m.hoatDong?'is-active':'is-inactive')}>{m.hoatDong?'Hoạt động':'Ngừng hoạt động'}</span></td></tr>)}</tbody></table></div>}
    </section><p className="admin-note">Thành viên cần có quyền đối tác trước khi được phân công. <Link to="/quan-tri/tai-khoan">Tra cứu tài khoản và cấp quyền <ArrowRight size={15} aria-hidden="true"/></Link></p>
    <MemberAssignment key={id} path={path+'/'+id+'/thanh-vien'} members={members.data??[]} saved={members.reload}/></>}</section>
}

function MemberAssignment({path,members,saved}:{path:string;members:Member[];saved:()=>void}) {
  const [q,search]=useState(''), [page,setPage]=useState(1), [id,select]=useState(0)
  const accounts=useResource<Page<{nguoiDungId:number;hoTen:string;email?:string}>>('/quan-tri/tai-khoan'+qs({q:q.trim(),trang:page,vaiTro:'DOI_TAC',hoatDong:'true'}))
  const current=members.find(m=>m.nguoiDungId===id)
  return <section className="surface admin-panel">
    <div className="admin-section-heading"><h2>Phân công hoặc cập nhật thành viên</h2></div>
    <div className="admin-toolbar"><AdminSearch placeholder="Tìm tài khoản đối tác theo tên hoặc email" value={q} change={s=>{search(s);setPage(1);select(0)}}/>
      <label>Tài khoản đối tác<select value={id} onChange={e=>select(+e.target.value)}><option value={0}>Chọn tài khoản</option>
        {accounts.data?.muc.map(a=><option key={a.nguoiDungId} value={a.nguoiDungId}>{a.hoTen} · {a.email||'#'+a.nguoiDungId}</option>)}
      </select></label></div>
    <LoadState {...accounts} retry={accounts.reload}/>
    {accounts.data?.tong===0 && <p className="admin-empty-copy">Không có tài khoản đối tác đang hoạt động phù hợp.</p>}
    {accounts.data && <Pager size={accounts.data.kichThuoc} page={accounts.data.trang} total={accounts.data.tong} change={p=>{setPage(p);select(0)}} label="Danh sách tài khoản đối tác"/>}
    {!!id && <div className="admin-wide-form"><EditorForm key={id} title={current?'Cập nhật thành viên':'Phân công thành viên'} button="Lưu phân công" fields={[
      {name:'quyen',label:'Quyền trong đơn vị',value:current?.quyen,options:[['QUAN_LY','Quản lý'],['NHAN_VIEN','Nhân viên']],required:true},
      {name:'active',label:'Trạng thái',value:current?.hoatDong===false?0:1,options:[[1,'Hoạt động'],[0,'Ngừng hoạt động']],required:true}
    ]} save={async f=>{await api(path+'/'+id,'PUT',{quyen:f.quyen,hoatDong:f.active==='1'});saved()}}/></div>}
  </section>
}
