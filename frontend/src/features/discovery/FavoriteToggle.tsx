import { useState } from 'react'
import { BookmarkCheck, Bookmark } from 'lucide-react'
import { api } from '../../shared/api'
import { useResource, useAction } from '../../shared/hooks'
import { Feedback, LoadState } from '../../shared/ui'

export function FavoriteToggle({ id }: { id:number }) {
  const path=`/di-san/${id}/yeu-thich`
  const state=useResource<{daLuu:boolean}>(path), action=useAction()
  const [confirmed,setConfirmed]=useState<boolean>()
  const saved=confirmed ?? state.data?.daLuu
  if(saved===undefined) return <LoadState {...state} retry={state.reload}/>
  return <><button type="button" className="button outline" aria-pressed={saved} disabled={action.busy} onClick={()=>void action.run(async()=>{
    await api(path,saved?'DELETE':'PUT');setConfirmed(!saved)
  },saved?'Đã bỏ lưu địa điểm.':'Đã thêm vào danh sách yêu thích.')}>{saved?<BookmarkCheck size={17}/>:<Bookmark size={17}/>} {saved?'Đã lưu yêu thích · Bỏ lưu':'Lưu yêu thích'}</button>
  <Feedback error={action.error} message={action.message}/></>
}
