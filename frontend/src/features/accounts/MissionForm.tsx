import { useState } from 'react'
import { api } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Feedback, LoadState } from '../../shared/ui'
import { numberOrNull } from '../../shared/format'
import type { Mission } from './MissionStudio'

const base = '/quan-tri/nhiem-vu'
export function MissionForm({row, saved, cancel, badgeVersion=0, setBusy}: {row?:Mission; badgeVersion?:number; setBusy?:(value:boolean)=>void; saved:(id:number, quiz:boolean)=>void; cancel?:()=>void}) {
  const textOnly = row?.congKhai || row?.daCoTienDo
  const badges = useResource<{huyHieuId:number; ten:string}[]>(textOnly ? null : base+'/huy-hieu?v='+badgeVersion)
  const [kind, setKind] = useState(row?.loai ?? 'QUIZ')
  const action = useAction()
  return <form className="surface form-stack block" onSubmit={e=>{
    e.preventDefault()
    if (action.busy) return
    const form = new FormData(e.currentTarget)
    const field = (key:string) => String(form.get(key) ?? '').trim()
    setBusy?.(true)
    void action.run(async()=>{
      const text = { ten:field('ten'), moTa:field('moTa'), phienBan:row?.phienBan }
      if (!text.ten || !text.moTa) throw Error('Hãy nhập tên và mô tả nhiệm vụ.')
      if (row && textOnly) {
        await api(`${base}/${row.nhiemVuId}/mo-ta`, 'PUT', text)
        saved(row.nhiemVuId, kind === 'QUIZ')
        return
      }
      const result = await api<{nhiemVuId:number}|undefined>(row ? `${base}/${row.nhiemVuId}` : base, row?'PUT':'POST', {
        ...text, loai:kind, batDauUtc:row?.batDauUtc ?? new Date().toISOString(), ketThucUtc:row?.ketThucUtc,
        huyHieuId:numberOrNull(field('badge')), soDiSanCanDat:kind==='QUIZ'?null:Number(field('target')),
        diSanId:kind==='QUIZ'?row?.diSanId:null, loaiDiSanId:kind==='DEM_DI_SAN'?row?.loaiDiSanId:null,
      })
      saved(row?.nhiemVuId ?? result!.nhiemVuId, kind === 'QUIZ')
    }).finally(()=>setBusy?.(false))
  }}>
    <h3>{row?'Sửa nhiệm vụ':'Thêm nhiệm vụ'}</h3>
    {textOnly && <p className="admin-note">{row?.daCoTienDo ? 'Đã có người tham gia. Chỉ sửa tên và mô tả để bảo toàn kết quả.' : 'Ẩn nhiệm vụ trước khi thay đổi quy tắc hoặc phần thưởng.'}</p>}
    <label>Tên nhiệm vụ<input name="ten" defaultValue={row?.ten} maxLength={160} required/></label>
    <label>Mô tả<textarea name="moTa" defaultValue={row?.moTa} maxLength={800} required/></label>
    {!textOnly && <>
      <label>Loại nhiệm vụ<select name="loai" value={kind} onChange={e=>setKind(e.target.value)}><option value="QUIZ">Trắc nghiệm</option><option value="DEM_DI_SAN">Đếm di sản đã ghé</option></select></label>
      {kind==='DEM_DI_SAN' && <label>Số di sản cần ghé<input type="number" name="target" defaultValue={row?.soDiSanCanDat} min={1} max={500} required/></label>}
      <LoadState {...badges} retry={badges.reload}/>
      {badges.data && <label>Huy hiệu thưởng<select name="badge" defaultValue={row?.huyHieuId ?? ''}><option value="">Không tặng huy hiệu</option>{badges.data.map(b=><option key={b.huyHieuId} value={b.huyHieuId}>{b.ten}</option>)}</select></label>}
      {!row && <p className="admin-note">Nhiệm vụ mới được lưu ở trạng thái ẩn.{kind==='QUIZ' && ' Thêm ít nhất một câu hỏi trước khi công khai.'}</p>}
    </>}
    <Feedback error={action.error} message={action.message}/>
    <div className="admin-actions">
      {cancel && <button type="button" className="button outline" disabled={action.busy} onClick={cancel}>Hủy</button>}
      <button className="button primary" disabled={action.busy || (!textOnly && !badges.data)}>{row?'Lưu thay đổi':'Tạo nhiệm vụ'}</button>
    </div>
  </form>
}
