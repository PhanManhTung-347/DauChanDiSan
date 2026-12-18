import { useEffect, useState } from 'react'
import { api, fetchMedia } from '../../shared/api'
import { money } from '../../shared/format'
import { useAction, useResource } from '../../shared/hooks'
import { Pager } from '../../shared/Pager'
import type { Gallery, Page } from '../../shared/types'
import { Empty, Feedback, LoadState, Status } from '../../shared/ui'
import { vnDateTime } from './bookingModel'

type Preview = { traiNghiem: { ten:string; trangThai:string; moTa:string; diaDiemTapTrung?:string; thoiLuongPhut:number; giaMoiNguoi?:number; anhBiaPath?:string; videoPath?:string; tenDoiTac:string; doiTacHoatDong:boolean; tenDiSan?:string; diSanCongKhai:boolean }; media:Gallery[]; lich:{lichTraiNghiemId:number;batDauUtc:string;ketThucUtc:string;sucChua:number;trangThai:string}[] }
type Review = Gallery & { nguoiDungId:number; tenNguoiViet:string; soSao:number; noiDung?:string; congKhai:boolean; taoLucUtc:string }

function Attachment({base,path,title,video}:{base:string;path?:string;title:string;video?:boolean}) {
  const [expanded, expand]=useState(false)
  if(!path || path.startsWith('demo/')) return null
  return <details onToggle={e=>expand(e.currentTarget.open)}><summary>{title}</summary>
    {expanded && <PreviewFile path={path} base={base} title={title} video={video}/>}
  </details>
}

export function PreviewFile({base,path,title,video}:{base:string;path:string;title:string;video?:boolean}) {
  const [state,setState]=useState<{url?:string;error?:string}>({})
  useEffect(()=>{
    if(path.startsWith('/images/')) return
    const abort=new AbortController();let url:string|undefined
    fetchMedia('/api'+base+'/xem-truoc/media?path='+encodeURIComponent(path),abort.signal).then(blob=>{
      if(abort.signal.aborted) return
      url=URL.createObjectURL(blob);setState({url})
    }).catch(()=>{if(!abort.signal.aborted)setState({error:'Không tải được tệp đính kèm.'})})
    return ()=>{abort.abort();if(url)URL.revokeObjectURL(url)}
  },[base,path])
  const url=path.startsWith('/images/') ? path : state.url
  if(!url) return <LoadState loading={!state.error} error={state.error}/>
  return video ? <video controls playsInline preload="metadata" aria-label={title} src={url}/> : <img className="review-photo" src={url} alt={title}/>
}

export function ExperienceInspection({id,onClose}:{id:number;onClose:()=>void}) {
  const [page,setPage]=useState(1)
  const base=`/quan-tri/trai-nghiem/${id}`, preview=useResource<Preview>(base+'/xem-truoc'), reviews=useResource<Page<Review>>(base+'/danh-gia?trang='+page), action=useAction()
  const detail=preview.data?.traiNghiem
  const media=(row:Gallery)=> <><Attachment base={base} path={row.anhPath} title={row.chuThich || 'Xem ảnh'}/><Attachment base={base} path={row.videoPath} title={row.chuThich || 'Xem video'} video/></>
  return <section className="surface block" aria-label="Xem trước và duyệt đánh giá"><div className="section-heading"><h2>Xem trước trải nghiệm</h2><button type="button" className="button quiet" onClick={onClose}>Đóng xem trước</button></div>
    <LoadState {...preview} retry={preview.reload}/>
    {detail && <><Status value={detail.trangThai}/><h3>{detail.ten}</h3><p>{detail.tenDoiTac}{!detail.doiTacHoatDong && ' (đã ngừng hoạt động)'}{detail.tenDiSan && ` · ${detail.tenDiSan}${!detail.diSanCongKhai?' (chưa công khai)':''}`}</p>
      <p>{money(detail.giaMoiNguoi)} · {detail.thoiLuongPhut} phút</p><p>{detail.diaDiemTapTrung}</p><p className="prose">{detail.moTa}</p>
      {media({anhPath:detail.anhBiaPath,videoPath:detail.videoPath})}{preview.data?.media.map(x=><div key={x.mediaId}>{media(x)}</div>)}
      <h3>Ca sắp tới và đang diễn ra</h3>{preview.data?.lich.length === 0 && <p>Chưa có ca.</p>}
      {preview.data?.lich.map(x=><p key={x.lichTraiNghiemId}>{vnDateTime(x.batDauUtc)} – {vnDateTime(x.ketThucUtc)} · {x.sucChua} khách · <Status value={x.trangThai}/></p>)}</>}
    <h3 className="block">Kiểm duyệt đánh giá</h3><LoadState {...reviews} retry={reviews.reload}/><Feedback error={action.error} message={action.message}/>
    {reviews.data?.tong===0 && <Empty title="Chưa có đánh giá."/>}
    {reviews.data?.muc.map(row=><article className="record" key={row.nguoiDungId}><div className="inline"><strong>{row.tenNguoiViet} · {row.soSao}/5 sao</strong><Status value={row.congKhai?'CONG_KHAI':'AN'}/></div>
      <small>{vnDateTime(row.taoLucUtc)}</small><p>{row.noiDung}</p>{media(row)}
      <button type="button" className="button outline" disabled={action.busy} onClick={()=>void action.run(async()=>{
        await api(`${base}/danh-gia/${row.nguoiDungId}/cong-khai`,'PUT',{congKhai:!row.congKhai});reviews.reload()
      },row.congKhai?'Đã ẩn đánh giá khỏi trang công khai.':'Đã hiện lại đánh giá.')}>{row.congKhai?'Ẩn đánh giá':'Hiện lại đánh giá'}</button>
    </article>)}
    {reviews.data && <Pager page={page} size={reviews.data.kichThuoc} total={reviews.data.tong} change={setPage} label="Trang đánh giá trải nghiệm"/>}
  </section>
}
