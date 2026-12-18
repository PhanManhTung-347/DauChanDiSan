import { useEffect, useRef, useState } from 'react'
import { api, ApiError, privateMedia, upload } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import type { Gallery } from '../../shared/types'
import { Feedback, LoadState, ProtectedPhoto } from '../../shared/ui'

type Item = Gallery & { thuTu:number; mediaId:number }
function nextOrder(items:Item[]) {
  const used=new Set(items.map(x=>x.thuTu)), max=Math.max(0,...used)
  if (max<32767) return max+1
  for(let i=1;i<=32767;i++) if(!used.has(i)) return i
  return null
}
export function VideoPreview({ path }: { path: string }) {
  const [play, setPlay] = useState(false)
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!play) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    privateMedia(path, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(blob); setUrl(objectUrl)
    }).catch(() => { if (!controller.signal.aborted) setUrl('') })
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [play, path])
  return !play ? <button className="button quiet" onClick={() => setPlay(true)}>Xem video</button>
    : url ? <video controls playsInline src={url}/> : <p>{url === '' ? 'Video chưa khả dụng.' : 'Đang tải video…'}</p>
}
export function HeritageAlbum({id}:{id:number}) {
  const endpoint='/quan-tri/di-san/'+id, detail=useResource<{media:Item[];diSan:{videoPath?:string;trangThai:string}}>(endpoint), action=useAction()
  const [override,setOverride]=useState(''), cached=useRef<{file:File;path:string}|undefined>(undefined)
  const items=detail.data?.media??[], order=override || String(nextOrder(items)??'')
  return <section className="cu-album"><h3>Thư viện ảnh và video</h3><LoadState {...detail} retry={detail.reload}/>
    {detail.data && <>
      {detail.data.diSan.videoPath && <VideoPreview path={detail.data.diSan.videoPath}/>}
      {items.length ? <div className="cu-pair">{items.map(x=><article className="cu-item" key={x.mediaId}>
        {x.anhPath && !x.anhPath.startsWith('demo/') && <ProtectedPhoto path={x.anhPath} alt={x.chuThich??'Ảnh tư liệu'}/>}
        {x.videoPath && !x.videoPath.startsWith('demo/') && <VideoPreview path={x.videoPath}/>}
        <strong>#{x.thuTu} · {x.chuThich || (x.anhPath?'Ảnh tư liệu':'Video tư liệu')}</strong>
        <button className="button quiet" disabled={action.busy} onClick={() => {
          if (window.confirm(`Gỡ mục #${x.thuTu} khỏi thư viện di sản?`)) void action.run(async () => {
            await api(`${endpoint}/media/${x.mediaId}`, 'DELETE'); detail.reload()
          }, 'Đã gỡ khỏi thư viện.')
        }}>Gỡ khỏi thư viện</button>
      </article>)}</div> : !detail.data.diSan.videoPath && <p>Thư viện chưa có ảnh hoặc video.</p>}
      {detail.data.diSan.trangThai === 'CONG_KHAI' && <p>Ảnh thêm vào thư viện sẽ hiển thị ngay trên trang công khai.</p>}
      <form className="cu-form" onSubmit={e=>{e.preventDefault(); const form=e.currentTarget, fields=new FormData(form), image=fields.get('image'); if(!(image instanceof File) || !image.size)return
        void action.run(async()=>{
          if(items.some(x=>x.thuTu===Number(order)))throw new Error('Thứ tự này đang được dùng. Hãy chọn số khác.')
          if(cached.current?.file!==image)cached.current={file:image,path:await upload(image)}
          try {await api(endpoint+'/media','POST',{anhPath:cached.current.path,chuThich:fields.get('caption'),thuTu:Number(order)})}
          catch(err){if(err instanceof ApiError && err.status===409){setOverride('');detail.reload()}throw err}
          cached.current=undefined;form.reset();setOverride('');detail.reload()
        },'Đã thêm ảnh vào thư viện di sản.')
      }}><label>Ảnh tư liệu<input required name="image" type="file" accept="image/jpeg,image/png,image/webp"/></label>
      <label>Chú thích và nguồn<input required name="caption" maxLength={250}/></label>
      <label>Thứ tự trong thư viện<input type="number" min="1" max="32767" required value={order} onChange={e=>setOverride(e.target.value)}/></label>
      <button className="button outline" disabled={action.busy || !order}>Thêm ảnh</button></form></>}
    <Feedback error={action.error} message={action.message}/></section>
}
