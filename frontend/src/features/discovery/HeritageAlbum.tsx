import { useRef, useState } from 'react'
import { api, ApiError, upload } from '../../shared/api'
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
export function HeritageAlbum({id}:{id:number}) {
  const endpoint='/quan-tri/di-san/'+id, detail=useResource<{media:Item[]}>(endpoint), action=useAction()
  const [override,setOverride]=useState(''), cached=useRef<{file:File;path:string}|undefined>(undefined)
  const items=detail.data?.media??[], order=override || String(nextOrder(items)??'')
  return <section className="surface"><h2>Thư viện ảnh di sản</h2><LoadState {...detail} retry={detail.reload}/>
    {detail.data && <>{items.length ? <ol>{items.map(x=><li key={x.mediaId}><strong>Số {x.thuTu}</strong> · {x.chuThich || (x.anhPath?'Ảnh tư liệu':'Video tư liệu')}
      {x.anhPath && !x.anhPath.startsWith('demo/') && <details><summary>Xem ảnh</summary><ProtectedPhoto path={x.anhPath} alt={x.chuThich??'Ảnh tư liệu'}/></details>}</li>)}</ol> : <p>Thư viện chưa có ảnh hoặc video.</p>}
      <form className="form-stack" onSubmit={e=>{e.preventDefault(); const form=e.currentTarget, fields=new FormData(form), image=fields.get('image'); if(!(image instanceof File) || !image.size)return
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
