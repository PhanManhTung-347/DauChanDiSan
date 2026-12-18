import { useRef, useState } from 'react'
import { Camera, LocateFixed } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, qs, upload } from '../../shared/api'
import { vnDate } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { Empty, Feedback, LoadState, PageTitle, ProtectedPhoto } from '../../shared/ui'
import { Pager } from '../../shared/Pager'
import type { Page, Heritage } from '../../shared/types'
import { position } from './position'

type CheckIn = {checkInId:number;tenDiSan:string;ngayDiaPhuong:string;khoangCachM:number;ghiChu?:string;anhPath?:string}
export function CheckInFormPage() {
  const [params]=useSearchParams(), [heritage,setHeritage]=useState(params.get('diSanId')??'')
  const [query,setQuery]=useState(''), [placePage,setPlacePage]=useState(1), [historyPage,setHistoryPage]=useState(1)
  const places=useResource<Page<Heritage>>('/di-san'+qs({q:query,trang:placePage,kichThuoc:20}))
  const selected=useResource<Page<Heritage>>(heritage?'/di-san'+qs({diSanId:heritage,kichThuoc:1}):null)
  const pick=places.data?.muc.find(p=>String(p.diSanId)===heritage)??selected.data?.muc[0]
  const history=useResource<Page<CheckIn>>('/check-in'+qs({trang:historyPage}))
  const [gps,setGps]=useState<GeolocationCoordinates>(), [photo,setPhoto]=useState<File>()
  const uploaded=useRef<{file:File;path:string}|undefined>(undefined), attempt=useRef<{payload:string;id:string}|undefined>(undefined), locked=useRef(false)
  const locate=useAction(),action=useAction()
  const lowAccuracy=gps && pick?.saiSoGpsToiDaM!=null && gps.accuracy>pick.saiSoGpsToiDaM
  return <><PageTitle eyebrow="DẤU CHÂN CỦA TÔI" title="Check-in di sản" text="Chọn địa điểm bạn đang ghé, lấy GPS ngay tại đó rồi ghi nhận chuyến đi."/>
    <div className="detail-columns reverse"><section className="surface"><h2><Camera size={22}/> Ghi dấu chuyến đi</h2>
      <label>Lọc danh mục theo tên<input type="search" maxLength={100} value={query} onChange={e=>{setQuery(e.target.value);setPlacePage(1)}} placeholder="Tên di sản…"/></label>
      <LoadState {...places} retry={places.reload}/>{places.data && <Pager page={placePage} size={20} total={places.data.tong} change={setPlacePage} label="Trang danh mục check-in"/>}
      <form className="form-stack" onSubmit={e=>{
        e.preventDefault();const form=e.currentTarget,f=new FormData(form)
        if(locked.current)return
        locked.current=true
        void action.run(async()=>{
          if(!pick || !gps || lowAccuracy)throw new Error('Chọn di sản và lấy GPS đủ chính xác trước khi gửi.')
          if(photo && (!['image/jpeg','image/png','image/webp'].includes(photo.type) || photo.size>32*1024*1024))throw new Error('Chọn ảnh JPEG, PNG hoặc WebP tối đa 32 MiB.')
          if(photo && uploaded.current?.file!==photo)uploaded.current={file:photo,path:await upload(photo)}
          const input={diSanId:pick.diSanId,viDo:gps.latitude,kinhDo:gps.longitude,saiSoGpsM:gps.accuracy,ghiChu:f.get('note'),anhPath:photo?uploaded.current?.path:undefined}
          const payload=JSON.stringify(input)
          if(attempt.current?.payload!==payload)attempt.current={id:crypto.randomUUID(),payload}
          await api('/check-in','POST',{...input,maYeuCau:attempt.current.id})
          form.reset();setPhoto(undefined);uploaded.current=undefined;attempt.current=undefined;setGps(undefined);setHistoryPage(1);history.reload()
        },'Đã lưu dấu chân mới.').finally(()=>{locked.current=false})
      }}>
      <label>Di sản<select disabled={action.busy} required value={heritage} onChange={e=>{setHeritage(e.target.value);setGps(undefined)}}><option value="">Chọn di sản</option>
        {heritage && !places.data?.muc.some(p=>String(p.diSanId)===heritage) && <option value={heritage}>{pick?.ten??'Di sản đã chọn'}</option>}
        {places.data?.muc.map(p=><option key={p.diSanId} value={p.diSanId}>{p.ten}</option>)}</select></label>
      {heritage && !pick && <><LoadState {...selected} retry={selected.reload}/>{selected.data?.tong===0 && <p>Di sản đã chọn không còn công khai.</p>}</>}
      {places.data?.tong===0 && <p>Không tìm thấy di sản khớp từ khóa.</p>}
      <button type="button" className="button outline" disabled={locate.busy || action.busy} onClick={()=>void locate.run(async()=>{setGps(undefined);setGps(await position())},'Đã nhận vị trí GPS.')}><LocateFixed size={17}/>{locate.busy?'Đang lấy GPS…':gps?'Lấy lại vị trí':'Lấy vị trí hiện tại'}</button>
      <Feedback error={locate.error} message={gps?locate.message:undefined}/>
      {gps && <p>Sai số thiết bị: {Math.ceil(gps.accuracy)} m{pick?.saiSoGpsToiDaM!=null && ` · Tối đa cho phép: ${pick.saiSoGpsToiDaM} m`}.</p>}
      {lowAccuracy && <Feedback error="GPS chưa đủ chính xác. Thử lấy lại vị trí ở nơi thông thoáng; ghi chú và ảnh vẫn được giữ."/>}
      <label>Ghi chú<textarea name="note" maxLength={500} rows={3} disabled={action.busy}/></label>
      <label>Ảnh chuyến đi<input type="file" accept="image/jpeg,image/png,image/webp" disabled={action.busy} onChange={e=>{setPhoto(e.target.files?.[0]);uploaded.current=undefined}}/></label>
      <button className="button primary" disabled={action.busy||locate.busy||!pick||!gps||!!lowAccuracy}>{action.busy?'Đang lưu…':'Xác nhận check-in'}</button><Feedback error={action.error} message={action.message}/>
      {action.message && <Link className="text-link" to="/nhiem-vu">Xem tiến độ nhiệm vụ</Link>}
      </form></section><section className="surface"><h2>Lịch sử check-in</h2><LoadState {...history} retry={history.reload}/>
      {history.data?.muc.map(row=><article className="record" key={row.checkInId}><small>{vnDate(row.ngayDiaPhuong)} · {Math.round(row.khoangCachM)} m</small><h3>{row.tenDiSan}</h3><p>{row.ghiChu}</p>{row.anhPath && !row.anhPath.startsWith('demo/') && <ProtectedPhoto path={row.anhPath} alt={row.tenDiSan}/>}</article>)}
      {history.data?.tong===0 && <Empty title="Chưa có check-in."/>}{history.data && <Pager page={historyPage} total={history.data.tong} size={history.data.kichThuoc} change={setHistoryPage} label="Trang lịch sử check-in"/>}</section></div></>
}
