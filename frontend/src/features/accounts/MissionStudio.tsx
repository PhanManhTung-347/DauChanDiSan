import { useState } from 'react'
import { api } from '../../shared/api'
import { useResource, useAction } from '../../shared/hooks'
import { numberOrNull } from '../../shared/format'
import { EditorForm } from '../../shared/EditorForm'
import { Empty, Feedback, LoadState, PageTitle, Status } from '../../shared/ui'

const path = '/quan-tri/nhiem-vu'
type Mission = { nhiemVuId:number; ten:string; loai:string; moTa:string; congKhai:boolean; huyHieuId?:number; soDiSanCanDat?:number; batDauUtc:string; ketThucUtc?:string; diSanId?:number; loaiDiSanId?:number }
type Question = { cauHoiId:number; thuTu:number; noiDung:string; giaiThich?:string; luaChon:{noiDung:string; dung:boolean}[] }
export function MissionStudio() {
  const list = useResource<Mission[]>(path)
  const badges = useResource<{huyHieuId:number; ten:string}[]>(path+'/huy-hieu')
  const [id,select] = useState(0)
  const row = list.data?.find(x=>x.nhiemVuId===id)
  const [qid,choose] = useState(0)
  const questions = useResource<Question[]>(row?.loai==='QUIZ'?path+'/'+id+'/cau-hoi':null)
  const q = questions.data?.find(x=>x.cauHoiId===qid)
  const action = useAction()
  return <section className="admin-page admin-editor-page"><PageTitle eyebrow="NHIỆM VỤ & HUY HIỆU" title="Soạn nhiệm vụ và huy hiệu" text="Quản lý nội dung, câu hỏi và huy hiệu thưởng cho nhiệm vụ khám phá di sản." />
    <section className="surface admin-panel"><div className="admin-section-heading"><div><h2>Chọn nhiệm vụ</h2><p>Chọn nhiệm vụ có sẵn để xem hoặc chỉnh sửa. Nhiệm vụ đang công khai cần được ẩn trước khi sửa nội dung.</p></div>{list.data && <span className="admin-count">{list.data.length} nhiệm vụ</span>}</div><LoadState {...list} retry={list.reload}/>
      <label>Nhiệm vụ<select value={id} onChange={e=>{select(Number(e.target.value));choose(0)}}>
        <option value={0}>Tạo nhiệm vụ mới</option>{list.data?.map(m=><option key={m.nhiemVuId} value={m.nhiemVuId}>{m.ten} · {m.congKhai?'Công khai':'Đang ẩn'} · #{m.nhiemVuId}</option>)}</select></label></section>
    {row && <div className="admin-record-summary"><div><span className="admin-overline">NHIỆM VỤ ĐANG CHỌN · #{id}</span><h2>{row.ten}</h2><p>{row.moTa}</p></div><Status value={row.congKhai?'CONG_KHAI':'AN'}/></div>}
    {(!id||row) && !row?.congKhai && <div className="admin-wide-form"><EditorForm key={id} title={row?'Thông tin nhiệm vụ':'Thông tin nhiệm vụ mới'} button={row?'Lưu thông tin nhiệm vụ':'Tạo nhiệm vụ'} fields={[
      {name:'ten',label:'Tên',required:true,value:row?.ten},{name:'moTa',label:'Mô tả',required:true,value:row?.moTa,type:'textarea'},
      {name:'loai',label:'Loại',required:true,value:row?.loai??'QUIZ',options:[['QUIZ','Trắc nghiệm'],['DEM_DI_SAN','Đếm di sản đã ghé']]},
      {name:'target',label:'Số di sản cần ghé (nhiệm vụ check-in)',type:'number',min:1,max:500,value:row?.soDiSanCanDat},
      {name:'badge',label:'Huy hiệu thưởng',value:row?.huyHieuId,options:badges.data?.map(b=>[b.huyHieuId,b.ten])??[]}
    ]} save={async f=>{
      if(f.loai==='DEM_DI_SAN'&&!f.target)throw Error('Nhập số di sản cần ghé.')
      const result=await api<{nhiemVuId:number}|undefined>(id?path+'/'+id:path,id?'PUT':'POST',{
        ...row,ten:f.ten,moTa:f.moTa,loai:f.loai,batDauUtc:row?.batDauUtc??new Date().toISOString(),
        huyHieuId:numberOrNull(f.badge),soDiSanCanDat:f.loai==='QUIZ'?null:Number(f.target),
        diSanId:f.loai==='QUIZ'?row?.diSanId:null,loaiDiSanId:f.loai==='DEM_DI_SAN'?row?.loaiDiSanId:null
      }); list.reload(); if(result)select(result.nhiemVuId)
    }}/></div>}
    {row && <div className="admin-actions"><button className="button outline" disabled={action.busy} onClick={()=>void action.run(async()=>{
      await api(path+'/'+id+'/cong-khai','PUT',{congKhai:!row.congKhai});list.reload()
    })}>{row.congKhai?'Ẩn nhiệm vụ':'Công khai nhiệm vụ'}</button></div>}
    {row?.loai==='QUIZ' && <section className="surface admin-panel"><div className="admin-section-heading"><div><h2>Câu hỏi trắc nghiệm</h2><p>Danh sách câu hỏi theo thứ tự trong nhiệm vụ.</p></div>{questions.data && <span className="admin-count">{questions.data.length} câu</span>}</div><LoadState {...questions} retry={questions.reload}/>
      {questions.data?.length===0 && <Empty title="Chưa có câu hỏi trong nhiệm vụ."/>}
      {questions.data?.map(x=><div className="admin-question" key={x.cauHoiId}><span className="admin-count">Câu {x.thuTu}</span><strong>{x.noiDung}</strong>{!row.congKhai && <button className="button quiet" aria-label={'Sửa câu hỏi '+x.thuTu} onClick={()=>choose(x.cauHoiId)}>Sửa</button>}</div>)}
      {!row.congKhai && <div className="admin-wide-form">{q && <button className="button outline" onClick={()=>choose(0)}>Chuyển sang câu hỏi mới</button>}<EditorForm key={id+'-'+qid} title={q?'Sửa câu hỏi':'Thêm câu hỏi'} button="Lưu câu hỏi" reset={!q} fields={[
        {name:'thuTu',label:'Thứ tự',type:'number',min:1,required:true,value:q?.thuTu??Math.max(0,...(questions.data??[]).map(x=>x.thuTu))+1},
        {name:'noiDung',label:'Câu hỏi',required:true,value:q?.noiDung},{name:'giaiThich',label:'Giải thích',value:q?.giaiThich},
        {name:'answers',label:'Các đáp án (mỗi dòng một đáp án)',type:'textarea',required:true,value:q?.luaChon.map(x=>x.noiDung).join('\n')},
        {name:'correct',label:'Số thứ tự đáp án đúng',type:'number',required:true,min:1,max:10,value:q?q.luaChon.findIndex(x=>x.dung)+1:1}
      ]} save={async f=>{
        const answers=f.answers.split('\n').map(s=>s.trim()).filter(Boolean)
        if(answers.length<2||answers.length>10||Number(f.correct)>answers.length)throw Error('Cần 2–10 đáp án và một đáp án đúng hợp lệ.')
        await api(path+'/'+id+'/cau-hoi'+(q?'/'+qid:''),q?'PUT':'POST',{thuTu:Number(f.thuTu),noiDung:f.noiDung,giaiThich:f.giaiThich,luaChon:answers.map((noiDung,i)=>({noiDung,dung:i+1===Number(f.correct)}))})
        questions.reload();choose(0)
      }}/>{q && <button className="button outline admin-danger" disabled={action.busy} onClick={()=>{if(confirm('Xóa câu hỏi này?'))void action.run(async()=>{
        await api(path+'/'+id+'/cau-hoi/'+qid,'DELETE');choose(0);questions.reload()
      })}}>Xóa câu hỏi</button>}</div>}
    </section>}
    <Feedback error={action.error} message={action.message}/>
    <div className="admin-section-intro"><h2>Huy hiệu thưởng</h2><p>Huy hiệu tạo tại đây sẽ xuất hiện trong danh sách chọn của biểu mẫu nhiệm vụ.</p></div><LoadState {...badges} retry={badges.reload}/>
    <div className="admin-wide-form"><EditorForm title="Tạo huy hiệu" button="Tạo huy hiệu" reset fields={[{name:'ma',label:'Mã huy hiệu',required:true},{name:'ten',label:'Tên huy hiệu',required:true},{name:'moTa',label:'Mô tả'}]}
      save={async f=>{await api(path+'/huy-hieu','POST',f);badges.reload()}}/></div>
  </section>
}
