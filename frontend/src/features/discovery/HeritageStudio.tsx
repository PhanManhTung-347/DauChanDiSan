import { useState } from 'react'
import { api } from '../../shared/api'
import { numberOrNull } from '../../shared/format'
import { EditorForm } from '../../shared/EditorForm'
import { useAction, useResource } from '../../shared/hooks'
import { LoadState,Feedback } from '../../shared/ui'
import type { Catalog, HeritageDetail } from '../../shared/types'
import { useSession } from '../accounts/session'

export function HeritageStudio({id,onSaved}:{id?:number;onSaved:()=>void}) {
  const path='/quan-tri/di-san'
  const catalog=useResource<Catalog>('/di-san/danh-muc')
  const detail=useResource<HeritageDetail & {chuDeIds:number[]}>(id?path+'/'+id:null)
  const [version,update]=useState(0)
  const {profile}=useSession()
  const action=useAction()
  const row=detail.data?.diSan as (HeritageDetail['diSan'] & {trangThai:string;giaVeThamKhao?:number;thoiLuongPhut?:number})|undefined
  const saved=()=>{detail.reload();onSaved();update(v=>v+1)}
  if(!catalog.data || (id && !row)) return <LoadState {...(catalog.data?detail:catalog)} retry={catalog.data?detail.reload:catalog.reload}/>
  const data=catalog.data
  return <section><EditorForm key={String(id)+'-'+version} title={id?'Phân loại và thông tin tham quan':'Tạo hồ sơ di sản'} reset={!id} fields={[
    ...(!id?[{name:'ten',label:'Tên di sản',required:true},{name:'slug',label:'Đường dẫn (ví dụ dai-noi-hue)',required:true},
      {name:'tomTat',label:'Tóm tắt',required:true},{name:'diaChi',label:'Địa chỉ',required:true},
      {name:'viDo',label:'Vĩ độ',type:'number' as const,step:'any',min:-90,max:90,required:true},{name:'kinhDo',label:'Kinh độ',type:'number' as const,step:'any',min:-180,max:180,required:true}]:[]),
    {name:'tinh',label:'Tỉnh thành',value:row?.tinhThanhId,required:true,options:data.tinhThanh.map(x=>[x.tinhThanhId,x.ten])},
    {name:'loai',label:'Loại di sản',value:row?.loaiDiSanId,required:true,options:data.loaiDiSan.map(x=>[x.loaiDiSanId,x.ten])},
    {name:'topics',label:'Mã chủ đề, cách nhau bằng dấu phẩy ('+data.chuDe.map(x=>x.chuDeId+' = '+x.ten).join(', ')+')',value:detail.data?.chuDeIds.join(', ')},
    {name:'gia',label:'Giá vé tham khảo (đồng)',type:'number',min:0,value:row?.giaVeThamKhao},
    {name:'minutes',label:'Thời lượng tham quan (phút)',type:'number',min:1,max:1440,value:row?.thoiLuongPhut},
    {name:'radius',label:'Bán kính check-in (m)',type:'number',min:10,max:3000,required:true,value:row?.banKinhCheckInM??150},
    {name:'gps',label:'Sai số GPS tối đa (m)',type:'number',min:5,max:500,required:true,value:row?.saiSoGpsToiDaM??50}
  ]} save={async f=>{
    const ids=f.topics.split(',').map(x=>x.trim()).filter(Boolean).map(Number)
    if(ids.some(n=>!data.chuDe.some(x=>x.chuDeId===n)))throw Error('Có mã chủ đề chưa hợp lệ.')
    await api(path+(id?'/'+id:''),id?'PUT':'POST',{...(row??{ten:f.ten,slug:f.slug,tomTat:f.tomTat,diaChi:f.diaChi,viDo:+f.viDo,kinhDo:+f.kinhDo,trangThai:'NHAP'}),
      tinhThanhId:+f.tinh,loaiDiSanId:+f.loai,chuDeIds:ids,giaVeThamKhao:numberOrNull(f.gia),thoiLuongPhut:numberOrNull(f.minutes),banKinhCheckInM:+f.radius,saiSoGpsToiDaM:+f.gps});saved()
  }}/>
  {id && detail.data && <><EditorForm title="Thêm khung giờ tham quan" fields={[
    {name:'day',label:'Thứ trong tuần (1–7)',type:'number',min:1,max:7,required:true},{name:'open',label:'Giờ mở',type:'time',required:true},{name:'close',label:'Giờ đóng',type:'time',required:true}
  ]} save={async f=>{await api(path+'/'+id+'/gio-tham-quan','POST',{thuTrongTuan:+f.day,gioMo:f.open+':00',gioDong:f.close+':00'});detail.reload()}}/>
    {detail.data.gioThamQuan.map(h=><p key={h.gioThamQuanId}>{h.thuTrongTuan} · {h.gioMo} – {h.gioDong} <button disabled={action.busy} onClick={()=>void action.run(async()=>{
      await api(path+'/'+id+'/gio-tham-quan/'+h.gioThamQuanId,'DELETE');detail.reload()
    })}>Gỡ khung giờ</button></p>)}
    <EditorForm title="Bổ sung nguồn tư liệu" reset fields={[{name:'tieuDe',label:'Tiêu đề',required:true},{name:'trichYeu',label:'Trích yếu',required:true,type:'textarea'},{name:'nguon',label:'Nguồn',required:true},{name:'urlNguon',label:'Liên kết nguồn',type:'url'}]}
      save={async f=>{await api(path+'/'+id+'/tu-lieu','POST',{...f,urlNguon:f.urlNguon||null});detail.reload()}}/>
    {detail.data.tuLieu.map(t=><p key={t.tuLieuId}>{t.tieuDe} · {t.nguon} {profile?.vaiTro.includes('QUAN_TRI') && <button disabled={action.busy} onClick={()=>void action.run(async()=>{
      await api(path+'/tu-lieu/'+t.tuLieuId+'/cong-khai','PUT',{congKhai:!(t as typeof t & {congKhai:boolean}).congKhai});detail.reload()
    })}>{(t as typeof t & {congKhai:boolean}).congKhai?'Ẩn':'Duyệt'}</button>}</p>)}
    <Feedback error={action.error} message={action.message}/></>}</section>
}
