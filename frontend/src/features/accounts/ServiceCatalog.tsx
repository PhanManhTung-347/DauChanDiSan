import { useState } from 'react'
import { api } from '../../shared/api'
import { numberOrNull } from '../../shared/format'
import { EditorForm } from '../../shared/EditorForm'
import { useResource } from '../../shared/hooks'
import { LoadState } from '../../shared/ui'

type Photo={anhId:number;anhPath:string;chuThich?:string;thuTu:number;hoatDong:boolean}
type Item={mucId:number;maMuc:string;ten:string;giaVnd?:number;thuTu:number;hoatDong:boolean}
export function ServiceCatalog({id}:{id:number}) {
  const path='/quan-tri/dich-vu/'+id+'/danh-muc'
  const r=useResource<{photos:Photo[];items:Item[];assets:string[]}>(path)
  const [pid,photo]=useState(0),[mid,item]=useState(0)
  if(!r.data)return <LoadState {...r} retry={r.reload}/>
  const data=r.data,p=data.photos.find(x=>x.anhId===pid),m=data.items.find(x=>x.mucId===mid)
  const visibility:[number,string][]=[[1,'Hiện'],[0,'Ẩn']]
  return <section><h2>Ảnh dịch vụ</h2><select aria-label="Ảnh dịch vụ" value={pid} onChange={e=>photo(+e.target.value)}><option value={0}>Thêm ảnh</option>
    {data.photos.map(x=><option value={x.anhId} key={x.anhId}>{x.chuThich||x.anhPath}</option>)}</select>
    <EditorForm key={'p'+pid+!!p} title="Ảnh trong danh bạ" fields={[
      {name:'anhPath',label:'Ảnh từ bộ sưu tập',required:true,value:p?.anhPath,options:data.assets.map(s=>[s,s.slice(16)])},
      {name:'chuThich',label:'Chú thích',value:p?.chuThich},{name:'pos',label:'Thứ tự',type:'number',min:1,required:true,value:p?.thuTu??Math.max(0,...data.photos.map(x=>x.thuTu))+1},
      {name:'show',label:'Hiển thị',required:true,value:p?.hoatDong===false?0:1,options:visibility}
    ]} save={async f=>{const x=await api<{anhId:number}>(path+'/anh'+(pid?'/'+pid:''),pid?'PUT':'POST',{...f,thuTu:+f.pos,hoatDong:f.show==='1'});r.reload();photo(x.anhId)}}/>
    <h2>Bảng giá phòng hoặc món</h2><select aria-label="Mục bảng giá" value={mid} onChange={e=>item(+e.target.value)}><option value={0}>Thêm mục</option>
      {data.items.map(x=><option value={x.mucId} key={x.mucId}>{x.ten}</option>)}</select>
    <EditorForm key={'m'+mid+!!m} title="Chi tiết giá" fields={[
      {name:'maMuc',label:'Mã mục',required:true,value:m?.maMuc},{name:'ten',label:'Tên phòng hoặc món',required:true,value:m?.ten},
      {name:'price',label:'Giá (đồng)',type:'number',min:0,value:m?.giaVnd},{name:'pos',label:'Thứ tự',required:true,type:'number',min:1,value:m?.thuTu??data.items.length+1},
      {name:'show',label:'Hiển thị',required:true,options:visibility,value:m?.hoatDong===false?0:1}
    ]} save={async f=>{const x=await api<{mucId:number}>(path+'/muc'+(mid?'/'+mid:''),mid?'PUT':'POST',{...f,giaVnd:numberOrNull(f.price),thuTu:+f.pos,hoatDong:f.show==='1'});r.reload();item(x.mucId)}}/>
  </section>
}
