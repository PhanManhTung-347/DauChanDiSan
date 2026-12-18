import { Activity, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChallengeAdmin } from './ChallengeAdmin'
import { PointLedgerAdmin } from './PointLedgerAdmin'
import { api } from '../../shared/api'
import { useResource, useAction } from '../../shared/hooks'
import { MissionForm } from './MissionForm'
import { EditorForm } from '../../shared/EditorForm'
import { Empty, Feedback, LoadState, PageTitle, Status } from '../../shared/ui'

const path = '/quan-tri/nhiem-vu'
export type Mission = { phienBan:string; daCoTienDo:boolean; nhiemVuId:number; ten:string; loai:string; moTa:string; congKhai:boolean; huyHieuId?:number; soDiSanCanDat?:number; batDauUtc:string; ketThucUtc?:string; diSanId?:number; loaiDiSanId?:number }
type Question = { cauHoiId:number; thuTu:number; noiDung:string; giaiThich?:string; luaChon:{noiDung:string; dung:boolean}[] }
const tabs = {
  missions: ['Nhiệm vụ & huy hiệu', 'Soạn nhiệm vụ và huy hiệu', 'Quản lý nội dung, câu hỏi và huy hiệu thưởng cho nhiệm vụ khám phá di sản.'],
  challenges: ['Thử thách', 'Thử thách cộng đồng', 'Tạo thử thách, theo dõi số người tham gia và hoàn thành.'],
  ledger: ['Sổ điểm', 'Sổ điểm cộng đồng', 'Tra cứu lịch sử cộng điểm và thu hồi các khoản điểm không hợp lệ.'],
} as const

export function MissionStudio() {
  const [tab, setTab] = useState<keyof typeof tabs>('missions')
  const [, title, text] = tabs[tab]
  return <section className="admin-page admin-editor-page">
    <PageTitle eyebrow="NHIỆM VỤ & HUY HIỆU" title={title} text={text} />
    <nav className="admin-tabs" aria-label="Quản lý nhiệm vụ và điểm">
      {(Object.keys(tabs) as (keyof typeof tabs)[]).map(key => <button key={key} type="button" aria-pressed={tab === key}
        className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{tabs[key][0]}</button>)}
    </nav>
    <Activity mode={tab === 'missions' ? 'visible' : 'hidden'}><MissionEditor /></Activity>
    <Activity mode={tab === 'challenges' ? 'visible' : 'hidden'}><ChallengeAdmin /></Activity>
    {tab === 'ledger' && <PointLedgerAdmin />}
  </section>
}

function MissionEditor() {
  const list = useResource<Mission[]>(path)
  const [badgeVersion, refreshBadges] = useState(0)
  const [params] = useSearchParams()
  const [id,select] = useState(() => Number(params.get('id')) || 0)
  const row = list.data?.find(x=>x.nhiemVuId===id)
  const [qid,choose] = useState(0)
  const questions = useResource<Question[]>(row?.loai==='QUIZ'?path+'/'+id+'/cau-hoi':null)
  const q = questions.data?.find(x=>x.cauHoiId===qid)
  const action = useAction()
  return <>
    <section className="surface admin-panel"><div className="admin-section-heading"><div><h2>Chọn nhiệm vụ</h2><p>Chọn nhiệm vụ có sẵn để xem hoặc chỉnh sửa. Ẩn nhiệm vụ trước khi thay đổi quy tắc hoặc câu hỏi.</p></div>{list.data && <span className="admin-count">{list.data.length} nhiệm vụ</span>}</div><LoadState {...list} retry={list.reload}/>
      <label>Nhiệm vụ<select value={id} onChange={e=>{select(Number(e.target.value));choose(0)}}>
        <option value={0}>Tạo nhiệm vụ mới</option>{list.data?.map(m=><option key={m.nhiemVuId} value={m.nhiemVuId}>{m.ten} · {m.congKhai?'Công khai':'Đang ẩn'} · #{m.nhiemVuId}</option>)}</select></label></section>
    {row && <div className="admin-record-summary"><div><span className="admin-overline">NHIỆM VỤ ĐANG CHỌN · #{id}</span><h2>{row.ten}</h2><p>{row.moTa}</p></div><Status value={row.congKhai?'CONG_KHAI':'AN'}/></div>}
    {(!id||row) && <div className="admin-wide-form"><MissionForm key={id} row={row} badgeVersion={badgeVersion} saved={key=>{list.reload();select(key)}}/></div>}
    {row && <div className="admin-actions"><button className="button outline" disabled={action.busy} onClick={()=>void action.run(async()=>{
      await api(path+'/'+id+'/cong-khai','PUT',{congKhai:!row.congKhai});list.reload()
    })}>{row.congKhai?'Ẩn nhiệm vụ':'Công khai nhiệm vụ'}</button></div>}
    {row?.loai==='QUIZ' && <section className="surface admin-panel"><div className="admin-section-heading"><div><h2>Câu hỏi trắc nghiệm</h2><p>Danh sách câu hỏi theo thứ tự trong nhiệm vụ.</p></div>{questions.data && <span className="admin-count">{questions.data.length} câu</span>}</div><LoadState {...questions} retry={questions.reload}/>
      {questions.data?.length===0 && <Empty title="Chưa có câu hỏi trong nhiệm vụ."/>}
      {questions.data?.map(x=><div className="admin-question" key={x.cauHoiId}><span className="admin-count">Câu {x.thuTu}</span><strong>{x.noiDung}</strong>{!row.congKhai && !row.daCoTienDo && <button className="button quiet" aria-label={'Sửa câu hỏi '+x.thuTu} onClick={()=>choose(x.cauHoiId)}>Sửa</button>}</div>)}
      {!row.congKhai && !row.daCoTienDo && <div className="admin-wide-form">{q && <button className="button outline" onClick={()=>choose(0)}>Chuyển sang câu hỏi mới</button>}<EditorForm key={id+'-'+qid} title={q?'Sửa câu hỏi':'Thêm câu hỏi'} button="Lưu câu hỏi" reset={!q} fields={[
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
    <div className="admin-section-intro"><h2>Huy hiệu thưởng</h2><p>Huy hiệu tạo tại đây sẽ xuất hiện trong danh sách chọn của biểu mẫu nhiệm vụ.</p></div>
    <div className="admin-wide-form"><EditorForm title="Tạo huy hiệu" button="Tạo huy hiệu" reset fields={[{name:'ten',label:'Tên huy hiệu',required:true,maxLength:120},{name:'moTa',label:'Mô tả',maxLength:500}]}
      save={async f=>{await api(path+'/huy-hieu','POST',f);refreshBadges(n=>n+1)}}/></div>
  </>
}
