import { useState } from 'react'
import { Share2 } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, upload } from '../../shared/api'
import type { Gallery, Page, Trip } from '../../shared/types'
import { Empty, Feedback, LoadState, MediaGallery, PageTitle } from '../../shared/ui'
import { useAction, useResource } from '../../shared/hooks'
import { today, vnDate } from '../../shared/format'
import { Pager } from '../../shared/Pager'

type CheckIn = { checkInId: number; diSanId: number; tenDiSan: string; ngayDiaPhuong: string; khoangCachM: number; ghiChu?: string; anhPath?: string }
export { CheckInFormPage as CheckInPage } from './CheckInFormPage'

type Journal = { nhatKyId: number; tieuDe: string; noiDung?: string; ngayGhi: string; maChiaSe?: string; congKhai: boolean; anhBiaPath?: string; videoPath?: string }
export function JournalsPage() {
  const [tripPage,setTripPage]=useState(1), [checkPage,setCheckPage]=useState(1)
  const trips = useResource<Page<Trip>>('/hanh-trinh?trang='+tripPage)
  const checkins = useResource<Page<CheckIn>>('/check-in?trang='+checkPage)
  const [search,setSearch] = useSearchParams()
  const requestedTrip = search.get('hanhTrinhId')
  const trip = requestedTrip ?? (trips.data?.muc[0] ? String(trips.data.muc[0].hanhTrinhId) : '')
  const journals = useResource<Journal[]>(trip ? '/so-tay/hanh-trinh/' + trip : null)
  const entryId=search.get('nhatKyId')
  const selected=journals.data?.find(j=>String(j.nhatKyId)===entryId)
  function setSelected(row?:Journal) { setSearch(row?{hanhTrinhId:trip,nhatKyId:String(row.nhatKyId)}:{hanhTrinhId:trip},{replace:true}) }
  const info = useResource<{ journal: Journal; media:(Gallery & {thuTu:number})[] }>(selected ? '/so-tay/' + selected.nhatKyId : null)
  const action = useAction()
  return <><PageTitle eyebrow="KỶ NIỆM CHUYẾN ĐI" title="Sổ tay hành trình" text="Một nơi để giữ lại những điều bạn đã thấy." />
    <LoadState {...trips} retry={trips.reload} />
    {trips.data?.tong === 0 && <Empty title="Sổ tay của bạn đang chờ chuyến đi đầu tiên."><Link to="/hanh-trinh">Tạo hành trình</Link></Empty>}
    {((trips.data?.muc.length ?? 0) > 0 || !!requestedTrip) && <div className="surface inline"><label>Hành trình<select value={trip} disabled={action.busy} onChange={e => setSearch(e.target.value ? {hanhTrinhId:e.target.value} : {})}><option value="">Chọn hành trình</option>
      {requestedTrip && !trips.data?.muc.some(x => String(x.hanhTrinhId) === requestedTrip) && <option value={requestedTrip}>Hành trình từ hồ sơ</option>}
      {trips.data?.muc.map(x => <option value={x.hanhTrinhId} key={x.hanhTrinhId}>{x.tieuDe}</option>)}</select></label>
      <Link className="text-link" to="/hanh-trinh">Quản lý hành trình</Link></div>}
    {trips.data && <Pager page={tripPage} total={trips.data.tong} size={trips.data.kichThuoc} change={page=>{if(trip && !requestedTrip)setSearch({hanhTrinhId:trip},{replace:true});setTripPage(page)}} label="Trang hành trình"/>}
    {trip && <div className="detail-columns reverse block"><section className="surface"><h2>{selected ? 'Sửa ghi chép' : 'Tạo ghi chép'}</h2>
      {entryId && journals.data && !selected && <p role="alert">Không tìm thấy ghi chép này trong hành trình. <button type="button" onClick={()=>setSelected(undefined)}>Về sổ tay</button></p>}
      {journals.data && ((!entryId && !selected) || info.data) && <form key={`${trip}/${selected?.nhatKyId ?? 'new'}`} className="form-stack" onSubmit={e => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form)
        void action.run(async () => {
          const file = f.get('image')
          const path = file instanceof File && file.size ? await upload(file) : info.data?.journal.anhBiaPath ?? null
          const fields = { tieuDe: f.get('title'), noiDung: f.get('text'), ngayGhi: f.get('date'), anhBiaPath: path, videoPath: info.data?.journal.videoPath ?? null }
          await api(selected ? '/so-tay/' + selected.nhatKyId : '/so-tay/hanh-trinh/' + trip, selected ? 'PUT' : 'POST',
            selected ? fields : { ...fields, checkInId: Number(f.get('checkIn')) || null })
          form.reset(); setSelected(undefined); journals.reload()
        })
      }}>
        <label>Tiêu đề<input name="title" defaultValue={info.data?.journal.tieuDe} required maxLength={160} /></label>
        <label>Ngày ghi<input name="date" type="date" required defaultValue={info.data?.journal.ngayGhi ?? today()} /></label>
        {!selected && <label>Gắn check-in<select name="checkIn"><option value="">Tùy chọn</option>
          {checkins.data?.muc.map(c => <option key={c.checkInId} value={c.checkInId}>{c.tenDiSan} · {vnDate(c.ngayDiaPhuong)}</option>)}</select></label>}
        {!selected && <><LoadState {...checkins} retry={checkins.reload}/>{checkins.data && <Pager page={checkPage} total={checkins.data.tong} size={checkins.data.kichThuoc} change={setCheckPage} label="Trang danh sách check-in để gắn"/>}</>}
        <label>Nội dung<textarea name="text" maxLength={16000} rows={6} defaultValue={info.data?.journal.noiDung} required /></label>
        <label>Ảnh bìa<input name="image" type="file" accept="image/*" /></label>
        <button className="button primary" disabled={action.busy}>Lưu ghi chép</button>
        {selected && <button type="button" className="button outline" onClick={() => setSelected(undefined)}>Tạo ghi chép mới</button>}
      </form>}
      {selected && info.data && <section className="surface block"><h3>Album ghi chép</h3>
        <MediaGallery title={selected.tieuDe} items={info.data.media}/>
        {info.data.media.map(m=><p key={m.mediaId}>{m.chuThich || 'Tệp '+m.thuTu} <button disabled={action.busy} onClick={()=>{if(confirm('Gỡ tệp khỏi album?'))void action.run(async()=>{
          await api('/so-tay/'+selected.nhatKyId+'/media/'+m.mediaId,'DELETE');info.reload()
        })}}>Gỡ</button></p>)}
        <form className="form-stack" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form),file=f.get('file')
          if(!(file instanceof File)||!file.size)return
          void action.run(async()=>{const path=await upload(file);await api('/so-tay/'+selected.nhatKyId+'/media','POST',{
            anhPath:path.endsWith('.mp4')?null:path,videoPath:path.endsWith('.mp4')?path:null,chuThich:f.get('caption'),
            thuTu:Math.max(0,...(info.data?.media??[]).map(m=>m.thuTu))+1
          });form.reset();info.reload()})
        }}><label>Ảnh hoặc video<input type="file" name="file" required accept="image/jpeg,image/png,image/webp,video/mp4"/></label>
          <label>Chú thích<input name="caption" maxLength={250}/></label><button disabled={action.busy}>Thêm vào album</button></form></section>}
      <LoadState {...info} retry={info.reload} /><Feedback error={action.error} message={action.message} /></section>
      <section className="surface"><h2>Ghi chép của tôi</h2><LoadState {...journals} retry={journals.reload} />
        {journals.data?.map(j => <article className="record" key={j.nhatKyId}><small>{vnDate(j.ngayGhi)} · {j.congKhai ? 'Công khai' : 'Riêng tư'}</small><h3>{j.tieuDe}</h3>
          <div className="inline"><button className="button quiet" onClick={() => setSelected(j)}>Sửa</button>
          <button className="button outline" disabled={action.busy} onClick={() => void action.run(async () => {
            await api(`/so-tay/${j.nhatKyId}/chia-se`, 'PUT', { congKhai: !j.congKhai })
            journals.reload()
          }, j.congKhai ? 'Đã chuyển sang riêng tư.' : 'Đã công khai ghi chép.')}><Share2 size={15} /> {j.congKhai ? 'Chuyển riêng tư' : 'Công khai'}</button>
          {j.congKhai && j.maChiaSe && <button onClick={()=>void action.run(()=>navigator.clipboard.writeText(location.origin+'/so-tay/chia-se/'+j.maChiaSe),'Đã sao chép liên kết.')}>Sao chép liên kết</button>}
          {j.congKhai && j.maChiaSe && <Link className="button outline" to={'/so-tay/chia-se/' + j.maChiaSe}>Mở trang chia sẻ</Link>}
          <button className="button quiet" disabled={action.busy} onClick={() => {
            if (confirm('Xóa ghi chép này?')) void action.run(async () => { await api('/so-tay/' + j.nhatKyId, 'DELETE'); if (selected?.nhatKyId === j.nhatKyId) setSelected(undefined); journals.reload() })
          }}>Xóa</button></div>
        </article>)}{journals.data?.length === 0 && <Empty title="Chưa có ghi chép nào." />}</section></div>}
  </>
}

export function SharedJournalPage() {
  const { code } = useParams()
  const entry = useResource<{ journal: Journal; media: Gallery[] }>('/so-tay/chia-se/' + code)
  const journal = entry.data?.journal
  return <><PageTitle eyebrow="TRANG SỔ TAY ĐƯỢC CHIA SẺ" title={journal?.tieuDe ?? 'Ghi chép di sản'} />
    <LoadState {...entry} retry={entry.reload} />{journal && <article className="surface prose"><p>{vnDate(journal.ngayGhi)}</p>
      <p>{journal.noiDung}</p>
      <MediaGallery title={journal.tieuDe} items={[{ anhPath: journal.anhBiaPath }, { videoPath: journal.videoPath }, ...(entry.data?.media ?? [])]} />
    </article>}</>
}
