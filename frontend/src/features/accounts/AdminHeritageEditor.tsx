import { useState } from 'react'
import { useResource } from '../../shared/hooks'
import type { Catalog } from '../../shared/types'
import { LoadState } from '../../shared/ui'
import { HeritageStudio } from '../discovery/HeritageStudio'
import type { RecordData } from '../discovery/CultureCatalog'
import '../discovery/culture.css'
import { AdminDialog } from './AdminList'

export function AdminHeritageEditor({ id, close, saved }: {id?:number; close:()=>void; saved:(id:number)=>void}) {
  const catalog=useResource<Catalog>('/di-san/danh-muc')
  const detail=useResource<RecordData>(id ? '/quan-tri/di-san/'+id : null)
  const [busy,setBusy]=useState(false)
  const [dirty,setDirty]=useState(false)
  const title=id?'Sửa di sản':'Thêm di sản'
  function cancel() {
    if (!busy && (!dirty || window.confirm('Bỏ những thay đổi chưa lưu?'))) close()
  }
  return <AdminDialog wide busy={busy} close={cancel} label={title}>
    <div className="admin-section-heading"><h2>{title}</h2><button className="button quiet" disabled={busy} onClick={cancel}>Đóng</button></div>
    <LoadState {...catalog} retry={catalog.reload}/><LoadState {...detail} retry={detail.reload}/>
    {catalog.data && (!id || detail.data) && <HeritageStudio autoSlug catalog={catalog.data} data={detail.data} onSaved={saved} cancel={cancel} setBusy={setBusy} setDirty={setDirty}/>}
  </AdminDialog>
}
