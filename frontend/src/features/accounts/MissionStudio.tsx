import { useState } from 'react'
import { api } from '../../shared/api'
import { useResource, useAction } from '../../shared/hooks'
import { numberOrNull } from '../../shared/format'
import { EditorForm } from '../../shared/EditorForm'
import { Feedback, LoadState } from '../../shared/ui'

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
  return <section><h1>Soạn nhiệm vụ và huy hiệu</h1><LoadState {...list} retry={list.reload}/>
    <label>Nhiệm vụ<select value={id} onChange={e=>{select(Number(e.target.value));choose(0)}}>
      <option value={0}>Tạo nhiệm vụ</option>{list.data?.map(m=><option key={m.nhiemVuId} value={m.nhiemVuId}>{m.ten}</option>)}</select></label>
    {(!id||row) && !row?.congKhai && <EditorForm key={id} title="Thông tin nhiệm vụ" fields={[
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
    }}/>}
    {row && <button className="button outline" disabled={action.busy} onClick={()=>void action.run(async()=>{
      await api(path+'/'+id+'/cong-khai','PUT',{congKhai:!row.congKhai});list.reload()
    })}>{row.congKhai?'Ẩn nhiệm vụ':'Công khai nhiệm vụ'}</button>}
    {row?.loai==='QUIZ' && <section><h2>Câu hỏi</h2><LoadState {...questions} retry={questions.reload}/>
      {questions.data?.map(x=><p key={x.cauHoiId}>{x.thuTu}. {x.noiDung} {!row.congKhai && <button onClick={()=>choose(x.cauHoiId)}>Sửa</button>}</p>)}
      {!row.congKhai && <><button onClick={()=>choose(0)}>Câu hỏi mới</button><EditorForm key={id+'-'+qid} title={q?'Sửa câu hỏi':'Thêm câu hỏi'} reset={!q} fields={[
        {name:'thuTu',label:'Thứ tự',type:'number',min:1,required:true,value:q?.thuTu??Math.max(0,...(questions.data??[]).map(x=>x.thuTu))+1},
        {name:'noiDung',label:'Câu hỏi',required:true,value:q?.noiDung},{name:'giaiThich',label:'Giải thích',value:q?.giaiThich},
        {name:'answers',label:'Các đáp án (mỗi dòng một đáp án)',type:'textarea',required:true,value:q?.luaChon.map(x=>x.noiDung).join('\n')},
        {name:'correct',label:'Số thứ tự đáp án đúng',type:'number',required:true,min:1,max:10,value:q?q.luaChon.findIndex(x=>x.dung)+1:1}
      ]} save={async f=>{
        const answers=f.answers.split('\n').map(s=>s.trim()).filter(Boolean)
        if(answers.length<2||answers.length>10||Number(f.correct)>answers.length)throw Error('Cần 2–10 đáp án và một đáp án đúng hợp lệ.')
        await api(path+'/'+id+'/cau-hoi'+(q?'/'+qid:''),q?'PUT':'POST',{thuTu:Number(f.thuTu),noiDung:f.noiDung,giaiThich:f.giaiThich,luaChon:answers.map((noiDung,i)=>({noiDung,dung:i+1===Number(f.correct)}))})
        questions.reload();choose(0)
      }}/>{q && <button disabled={action.busy} onClick={()=>{if(confirm('Xóa câu hỏi này?'))void action.run(async()=>{
        await api(path+'/'+id+'/cau-hoi/'+qid,'DELETE');choose(0);questions.reload()
      })}}>Xóa câu hỏi</button>}</>}
    </section>}
    <Feedback error={action.error} message={action.message}/>
    <EditorForm title="Tạo huy hiệu" reset fields={[{name:'ma',label:'Mã huy hiệu',required:true},{name:'ten',label:'Tên huy hiệu',required:true},{name:'moTa',label:'Mô tả'}]}
      save={async f=>{await api(path+'/huy-hieu','POST',f);badges.reload()}}/>
  </section>
}
