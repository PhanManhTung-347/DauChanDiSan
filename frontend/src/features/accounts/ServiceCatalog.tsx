import { useState } from 'react'
import { api } from '../../shared/api'
import { money, numberOrNull } from '../../shared/format'
import { EditorForm } from '../../shared/EditorForm'
import { useResource } from '../../shared/hooks'
import { Cover, LoadState } from '../../shared/ui'

type Photo = { anhId:number; anhPath:string; chuThich:string|null; thuTu:number; hoatDong:boolean }
type Item = { mucId:number; maMuc:string; ten:string; giaVnd:number|null; nhom:string|null; moTa:string|null; sucChua:number|null; anhPath:string|null; thuTu:number; hoatDong:boolean }
const visibility:[number,string][] = [[1,'Hiện'],[0,'Ẩn']]

function nextPhotoOrder(photos:Photo[]) {
  const positions = new Set(photos.map(x=>x.thuTu))
  const end = photos.at(-1)?.thuTu ?? 0 // API returns all positions, including hidden photos, in order.
  if (end < 32767) return end+1
  for (let i=1; i<=32767; i++) if (!positions.has(i)) return i
  return undefined
}

export function ServiceCatalog({id,food,onPhotosChanged}:{id:number;food:boolean;onPhotosChanged:()=>void}) {
  const path='/quan-tri/dich-vu/'+id+'/danh-muc'
  const r=useResource<{photos:Photo[];items:Item[];assets:string[]}>(path)
  const [pid,photo]=useState(0),[mid,item]=useState(0)
  if(!r.data)return <LoadState {...r} retry={r.reload}/>
  const data=r.data, p=data.photos.find(x=>x.anhId===pid), m=data.items.find(x=>x.mucId===mid)
  const assets = (current?:string|null):[string,string][] => [
    ...(current&&!data.assets.includes(current)?[[current,current+' (ảnh hiện tại)'] as [string,string]]:[]),
    ...data.assets.map(s=>[s,s.slice('/images/dich-vu/'.length)] as [string,string])]
  const subject = food?'món':'loại phòng'
  return <div className="admin-catalog-sections"><section className="surface admin-panel"><div className="admin-section-heading"><div><h2>Ảnh dịch vụ</h2><p>Ảnh đang hiển thị có thứ tự nhỏ nhất sẽ làm ảnh bìa. Khi sửa, chọn thứ tự của ảnh khác để đổi chỗ.</p></div><span className="admin-count">{data.photos.filter(x=>x.hoatDong).length} / {data.photos.length} ảnh hiện</span></div>
    {!!data.photos.length && <div className="adm-photos">{data.photos.map(x=><button key={x.anhId} type="button" aria-pressed={pid===x.anhId} onClick={()=>photo(x.anhId)}>
      <Cover slug="" path={x.anhPath} alt={x.chuThich || 'Ảnh dịch vụ'}/><span>#{x.thuTu} · {x.hoatDong?'Đang hiện':'Đang ẩn'}</span>
    </button>)}</div>}
    <label>Chọn ảnh để sửa<select value={pid} onChange={e=>photo(+e.target.value)}><option value={0}>Thêm ảnh mới</option>
      {data.photos.map(x=><option value={x.anhId} key={x.anhId}>{x.thuTu}. {x.chuThich||x.anhPath}{!x.hoatDong?' (ẩn)':''}</option>)}</select></label>
    {data.assets.length===0 && <p className="admin-note">Chưa có ảnh trong bộ sưu tập để chọn.</p>}
    {p && <div className="admin-selection-meta"><span className={'admin-status '+(p.hoatDong?'is-active':'is-inactive')}>{p.hoatDong?'Đang hiển thị':'Đang ẩn'}</span><span>Thứ tự {p.thuTu}</span></div>}
    {(!pid||p) && <div className="admin-wide-form"><EditorForm key={'p'+pid} title={p?'Chỉnh sửa ảnh danh bạ':'Thêm ảnh vào danh bạ'} button="Lưu ảnh dịch vụ" fields={[
      {name:'anhPath',label:'Ảnh từ bộ sưu tập',required:true,value:p?.anhPath,options:assets(p?.anhPath)},
      {name:'chuThich',label:'Chú thích',maxLength:200,value:p?.chuThich},
      {name:'pos',label:'Thứ tự',type:'number',min:1,max:32767,required:true,value:p?.thuTu??nextPhotoOrder(data.photos)},
      {name:'show',label:'Hiển thị',required:true,value:p?.hoatDong===false?0:1,options:visibility}
    ]} save={async f=>{
      if (!pid && data.photos.some(x=>x.thuTu===+f.pos)) throw Error('Vị trí ảnh đã được sử dụng. Hãy chọn thứ tự còn trống.')
      const saved=await api<{anhId:number}>(path+'/anh'+(pid?'/'+pid:''),pid?'PUT':'POST',{
        anhPath:f.anhPath,chuThich:f.chuThich||null,thuTu:+f.pos,hoatDong:f.show==='1'})
      r.reload();photo(saved.anhId);onPhotosChanged()
    }}/></div>}
    </section><section className="surface admin-panel"><div className="admin-section-heading"><div><h2>{food?'Thực đơn và giá món':'Loại phòng và giá mỗi đêm'}</h2><p>{food?'Quản lý danh sách món, giá bán và nhóm món trên danh bạ.':'Quản lý các loại phòng, sức chứa và giá theo đêm trên danh bạ.'}</p></div><span className="admin-count">{data.items.length} {subject}</span></div>
    <label>Chọn {subject} để sửa<select value={mid} onChange={e=>item(+e.target.value)}><option value={0}>Thêm {subject} mới</option>
      {data.items.map(x=><option value={x.mucId} key={x.mucId}>{x.thuTu}. {x.ten}{!x.hoatDong?' (ẩn)':''}</option>)}</select></label>
    {m && <div className="admin-selection-meta"><span className={'admin-status '+(m.hoatDong?'is-active':'is-inactive')}>{m.hoatDong?'Đang hiển thị':'Đang ẩn'}</span><span>{m.giaVnd==null?'Chưa nhập giá':money(m.giaVnd)}</span></div>}
    {(!mid||m) && <div className="admin-wide-form"><EditorForm key={'m'+mid} title={'Chi tiết '+subject} button={'Lưu '+subject} fields={[
      {name:'ten',label:'Tên '+subject,required:true,maxLength:160,value:m?.ten},
      {name:'nhom',label:food?'Nhóm món (ví dụ Đồ uống)':'Nhóm phòng',maxLength:80,value:m?.nhom},
      {name:'moTa',label:'Mô tả',type:'textarea',maxLength:500,value:m?.moTa},
      {name:'anhPath',label:'Ảnh '+subject+' (không bắt buộc)',options:assets(m?.anhPath),value:m?.anhPath},
      ...(food?[]:[{name:'sucChua',label:'Sức chứa riêng của loại phòng (người)',type:'number' as const,min:1,max:30,value:m?.sucChua}]),
      {name:'price',label:food?'Giá món (đồng)':'Giá một đêm (đồng)',type:'number',min:0,max:99999999999999,value:m?.giaVnd},
      {name:'pos',label:'Thứ tự',required:true,type:'number',min:1,max:32767,value:m?.thuTu??Math.min(32767,(data.items.at(-1)?.thuTu??0)+1)},
      {name:'show',label:'Hiển thị',required:true,options:visibility,value:m?.hoatDong===false?0:1}
    ]} save={async f=>{
      const saved=await api<{mucId:number}>(path+'/muc'+(mid?'/'+mid:''),mid?'PUT':'POST',{
        ten:f.ten,giaVnd:numberOrNull(f.price),thuTu:+f.pos,hoatDong:f.show==='1',
        ...((f.nhom||null)!==m?.nhom && {nhom:f.nhom||null}), ...((f.moTa||null)!==m?.moTa && {moTa:f.moTa||null}),
        ...((f.anhPath||null)!==m?.anhPath && {anhPath:f.anhPath||null}),
        ...(!food && numberOrNull(f.sucChua)!==m?.sucChua && {sucChua:numberOrNull(f.sucChua)})})
      r.reload();item(saved.mucId)
    }}/></div>}
    </section></div>
}
