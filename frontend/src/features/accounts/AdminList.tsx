import { useEffect, useRef, type ReactNode } from 'react'
import { CheckCircle2, Clock3, EyeOff, FilePenLine, Layers3, Search, XCircle } from 'lucide-react'

const states = {
  '': ['Tất cả', Layers3], CONG_KHAI: ['Công khai', CheckCircle2], CHO_DUYET: ['Chờ duyệt', Clock3],
  DA_DUYET: ['Đã duyệt', CheckCircle2], TU_CHOI: ['Từ chối', XCircle], NHAP: ['Bản nháp', FilePenLine], AN: ['Đang ẩn', EyeOff],
} as const
export type StateKey = keyof typeof states
export type StateCount = { nhom: string; trangThai: string; soLuong: number }
export function StateBar({ counts, options, value, change }: {
  counts?: StateCount[]; options: StateKey[]; value: string; change: (s: StateKey) => void
}) {
  return <nav className="adm-states" aria-label="Lọc theo trạng thái">{options.map(key => {
    const [label, Icon] = states[key]
    const count = counts?.reduce((sum, x) => !key || x.trangThai === key ? sum + x.soLuong : sum, 0)
    return <button type="button" key={key} data-state={key} aria-pressed={key === value} onClick={() => change(key)}>
      <span><Icon size={19}/></span><span>{label}<strong>{count ?? '—'}</strong></span>
    </button>
  })}</nav>
}
export function AdminSearch({value, change, placeholder}: {value:string; change:(s:string)=>void; placeholder:string}) {
  return <label className="admin-search"><span className="admin-visually-hidden">{placeholder}</span><span className="admin-search-field">
    <Search size={17}/><input type="search" maxLength={200} placeholder={placeholder} value={value} onChange={e=>change(e.target.value)}/>
  </span></label>
}
export function AdminDialog({label, close, busy, wide, children}: {label:string;close:()=>void;busy?:boolean;wide?:boolean;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog ref={ref} aria-label={label} className={'adm-dialog'+(wide?' is-wide':'')} onCancel={e=>{e.preventDefault();if(!busy)close()}}>{children}</dialog>
}
