import { useState } from 'react'
import { ServiceCatalog } from './ServiceCatalog'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import { numberOrNull } from '../../shared/format'
import { EditorForm } from '../../shared/EditorForm'
import { useResource } from '../../shared/hooks'
import { LoadState } from '../../shared/ui'
import { today } from '../../shared/format'
import type { Catalog } from '../../shared/types'

type Counts = {ten:string;soLuong:number}[]
type Overview = {totals:Record<string,number>; daily:{ngay:string;soLuong:number}[]; visits:Counts; bookings:Counts}
export function Dashboard() {
  const [range,setRange]=useState({tu:today().slice(0,8)+'01',den:today()})
  const data=useResource<Overview>('/quan-tri/thong-ke?'+new URLSearchParams(range))
  const labels:Record<string,string>={taiKhoan:'Tài khoản',diSan:'Di sản công khai',doiTac:'Đối tác hoạt động',choDuyet:'Đóng góp chờ duyệt',luotHoi:'Lượt hỏi trong kỳ',daLuu:'Hành trình lưu từ AI trong kỳ'}
  const tables = data.data && [
    {title:'Check-in theo ngày',rows:data.data.daily.map(x=>({ten:x.ngay,soLuong:x.soLuong}))},
    {title:'Di sản có nhiều check-in',rows:data.data.visits},{title:'Yêu cầu tham gia theo trạng thái',rows:data.data.bookings}]
  return <section><h1>Thống kê hoạt động</h1>
    <EditorForm title="Kỳ báo cáo" button="Xem thống kê" fields={[
      {name:'tu',label:'Từ ngày',type:'date',required:true,value:range.tu},{name:'den',label:'Đến ngày',type:'date',required:true,value:range.den}
    ]} save={async f=>{if(f.den<f.tu)throw Error('Ngày kết thúc phải từ ngày bắt đầu trở đi.');setRange({tu:f.tu,den:f.den})}}/>
    <LoadState {...data} retry={data.reload}/>{data.data && <div className="cards three">{Object.entries(data.data.totals).map(([k,v])=><article className="surface" key={k}><small>{labels[k]}</small><h2>{v}</h2></article>)}</div>}
    {tables?.map(t=><section className="surface block" key={t.title}><h2>{t.title}</h2>{t.rows.length?
      <table><tbody>{t.rows.map(x=><tr key={x.ten}><th>{x.ten}</th><td>{x.soLuong}</td></tr>)}</tbody></table>:<p>Chưa có hoạt động trong kỳ.</p>}</section>)}
    <Link to="/kiem-duyet">Mở hàng chờ kiểm duyệt</Link></section>
}

type Service={dichVuId:number;ten:string;slug:string;loai:string;tinhThanhId:number;diaChi:string;khuVuc?:string;moTa?:string;sucChuaPhong?:number;trangThai:string}
export function DirectoryAdmin() {
  const path='/quan-tri/dich-vu'
  const list=useResource<Service[]>(path), catalog=useResource<Catalog>('/di-san/danh-muc')
  const [id,set]=useState(0), [query,search]=useState('')
  const row=list.data?.find(s=>s.dichVuId===id)
  return <section><h1>Quản lý dịch vụ du lịch</h1><LoadState {...list} retry={list.reload}/>
    <label>Tìm theo tên<input value={query} onChange={e=>search(e.target.value)}/></label>
    <label>Dịch vụ<select value={id} onChange={e=>set(+e.target.value)}><option value={0}>Thêm dịch vụ</option>
      {list.data?.filter(x=>x.dichVuId===id||x.ten.toLowerCase().includes(query.toLowerCase())).map(x=><option key={x.dichVuId} value={x.dichVuId}>{x.ten}</option>)}</select></label>
    <EditorForm key={id+'-'+!!row} title={row?'Chỉnh sửa dịch vụ':'Dịch vụ mới'} fields={[
      {name:'ten',label:'Tên',required:true,value:row?.ten},{name:'slug',label:'Đường dẫn (ví dụ nha-hang-hue)',required:true,value:row?.slug},
      {name:'tinh',label:'Tỉnh thành',required:true,value:row?.tinhThanhId,options:catalog.data?.tinhThanh.map(x=>[x.tinhThanhId,x.ten])??[]},
      {name:'loai',label:'Loại',required:true,value:row?.loai,options:row?[[row.loai,row.loai]]:[['QUAN_AN','Quán ăn'],['KHACH_SAN','Khách sạn'],['HOMESTAY','Homestay']]},
      {name:'capacity',label:'Sức chứa mỗi phòng (lưu trú)',type:'number',min:1,max:30,value:row?.sucChuaPhong},
      {name:'diaChi',label:'Địa chỉ',required:true,value:row?.diaChi},{name:'khuVuc',label:'Khu vực',value:row?.khuVuc},
      {name:'moTa',label:'Mô tả',type:'textarea',value:row?.moTa},{name:'trangThai',label:'Trạng thái',required:true,value:row?.trangThai??'NHAP',options:[['NHAP','Nháp'],['CONG_KHAI','Công khai'],['AN','Ẩn']]}
    ]} save={async f=>{const item=await api<{dichVuId:number}>(path+(id?'/'+id:''),id?'PUT':'POST',{...f,tinhThanhId:Number(f.tinh),sucChuaPhong:numberOrNull(f.capacity)});list.reload();set(item.dichVuId)}}/>
    {row && <EditorForm key={'price'+id} title="Giá tham khảo theo ngày áp dụng" fields={[
      {name:'ngay',label:'Áp dụng từ',type:'date',required:true,value:today()},{name:'gia',label:row.loai==='QUAN_AN'?'Đồng/người/bữa':'Đồng/phòng/đêm',type:'number',min:0,required:true},{name:'nguon',label:'Nguồn giá'}
    ]} save={async f=>{await api(path+'/'+id+'/gia','POST',{...f,gia:Number(f.gia)})}}/>}{row && <ServiceCatalog key={id} id={id}/>}</section>
}

type Partner={doiTacId:number;ten:string;tinhThanhId:number;dienThoai?:string;email?:string;diaChi?:string;moTa?:string;hoatDong:boolean;anhDaiDienPath?:string}
type Member={nguoiDungId:number;hoTen:string;quyen:string;hoatDong:boolean}
export function PartnerAdmin() {
  const list=useResource<Partner[]>('/quan-tri/don-vi'), catalog=useResource<Catalog>('/di-san/danh-muc')
  const [id,set]=useState(0)
  const row=list.data?.find(x=>x.doiTacId===id), path='/quan-tri/doi-tac'
  const members=useResource<Member[]>(id?path+'/'+id+'/thanh-vien':null)
  return <section><h1>Đơn vị đối tác</h1><LoadState {...list} retry={list.reload}/>
    <select aria-label="Đơn vị" value={id} onChange={e=>set(+e.target.value)}><option value={0}>Tạo đơn vị</option>{list.data?.map(x=><option key={x.doiTacId} value={x.doiTacId}>{x.ten}</option>)}</select>
    <EditorForm key={id+'-'+!!row} title="Hồ sơ đơn vị" fields={[
      {name:'ten',label:'Tên đơn vị',required:true,value:row?.ten},{name:'tinh',label:'Tỉnh thành',required:true,value:row?.tinhThanhId,options:catalog.data?.tinhThanh.map(x=>[x.tinhThanhId,x.ten])??[]},
      {name:'email',label:'Email',value:row?.email},{name:'dienThoai',label:'Điện thoại',value:row?.dienThoai},{name:'diaChi',label:'Địa chỉ',value:row?.diaChi},{name:'moTa',label:'Mô tả',value:row?.moTa},
      {name:'active',label:'Trạng thái',options:[[1,'Hoạt động'],[0,'Ngừng hoạt động']],required:true,value:row?.hoatDong===false?0:1}
    ]} save={async f=>{const saved=await api<{doiTacId:number}>(path+(id?'/'+id:''),id?'PUT':'POST',{...f,email:f.email||null,tinhThanhId:Number(f.tinh),anhDaiDienPath:row?.anhDaiDienPath,hoatDong:f.active==='1'});list.reload();set(saved.doiTacId)}}/>
    {row && <><h2>Thành viên đơn vị</h2><LoadState {...members} retry={members.reload}/>{members.data?.map(m=><p key={m.nguoiDungId}>#{m.nguoiDungId} · {m.hoTen} · {m.quyen} · {m.hoatDong?'Hoạt động':'Ngừng'}</p>)}
    <EditorForm title="Phân công thành viên" key={'member'+id} fields={[
      {name:'user',label:'Mã tài khoản đã có quyền đối tác',required:true,type:'number',min:1},{name:'quyen',label:'Quyền trong đơn vị',options:[['QUAN_LY','Quản lý'],['NHAN_VIEN','Nhân viên']],required:true},
      {name:'active',label:'Trạng thái',value:1,options:[[1,'Hoạt động'],[0,'Ngừng hoạt động']],required:true}
    ]} save={async f=>{await api(path+'/'+id+'/thanh-vien/'+f.user,'PUT',{quyen:f.quyen,hoatDong:f.active==='1'});members.reload()}}/></>}</section>
}
