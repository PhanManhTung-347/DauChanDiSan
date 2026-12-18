import { useRef, useState, type ReactNode } from 'react'
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, ChartColumn, ChevronDown, ChevronUp, CircleAlert, ClipboardList, Compass, ChartNoAxesColumnIncreasing, Handshake, Inbox, Landmark, Layers3, LoaderCircle, MapPin, Minus, RefreshCw, SlidersHorizontal, Table2, UsersRound } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { today } from '../../shared/format'
import { useResource } from '../../shared/hooks'
import { contributionCountsPath, contributionStatuses, type ContributionCount } from '../discovery/contributionStatus'
import { contributionSnapshot, dailySeries, displayDay, isCount, periods, previousRange, rangeError, reportRange, validRows, type NamedCount, type Period, type Report, type ReportRange } from './adminOverviewData'
import { VisitTrend } from './VisitTrend'
import type { StateCount } from './AdminList'
import { AiActivityChart } from './AiActivityChart'
import './admin-overview.css'

const integer = new Intl.NumberFormat('vi-VN')
const percent = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
const num = (v?: number) => isCount(v) ? integer.format(v) : '—'
const sum = (rows: {soLuong:number}[]) => rows.reduce((s,x) => s+x.soLuong,0)
const fmtRange = (r:ReportRange) => `${displayDay(r.tu,true)} – ${displayDay(r.den,true)}`
const endpoint = (r:ReportRange) => '/quan-tri/thong-ke?' + new URLSearchParams(r)
const palette = ['var(--da-cyan)', 'var(--da-violet)', '#c57622', '#2c875e', '#bc5570']
const bookingStates: Record<string,[string,string]> = { DA_XAC_NHAN:['Đã xác nhận',palette[0]], DA_THAM_GIA:['Đã tham gia',palette[1]], CHO_XAC_NHAN:['Chờ xác nhận',palette[2]], DA_HUY:['Đã hủy',palette[4]], TU_CHOI:['Từ chối','#687b96'] }
const queueLink = (state:string) => '/kiem-duyet?trangThai='+state

function RangePicker({ range, active, apply }: {range:ReportRange;active?:Period;apply:(next:Period|ReportRange)=>void}) {
  const [open, setOpen] = useState(false), [error,setError] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const close = () => {setOpen(false);trigger.current?.focus()}
  return <div className="da-range-tools"><div className="da-periods" role="group" aria-label="Chọn kỳ báo cáo">{periods.map(p=><button type="button" key={p} aria-pressed={p===active} onClick={()=>{setOpen(false);apply(p)}}>{p} ngày</button>)}</div>
    <button ref={trigger} className={'da-custom' + (active ? '' : ' chosen')} type="button" aria-expanded={open} aria-controls="dashboard-date-form" onClick={()=>{if(!open)setError('');setOpen(!open)}}><SlidersHorizontal size={14}/>Tùy chọn<ChevronDown size={13}/></button>
    {open && <form id="dashboard-date-form" className="da-date-form" onKeyDown={e=>{if(e.key==='Escape')close()}} onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);const draft={tu:String(fields.get('tu')??''),den:String(fields.get('den')??'')};const msg=rangeError(draft);setError(msg);if(!msg){apply(draft);close()}}}>
      <strong>Khoảng thời gian</strong><span>1–366 ngày · Múi giờ Việt Nam</span><div><label>Từ ngày<input required type="date" min="2000-01-01" max="9998-12-31" name="tu" defaultValue={range.tu}/></label><label>Đến ngày<input required type="date" min="2000-01-01" max="9998-12-31" name="den" defaultValue={range.den}/></label></div>
      {error && <small role="alert">{error}</small>}<footer><button type="button" onClick={close}>Đóng</button><button className="da-apply">Áp dụng</button></footer></form>}
  </div>
}

function PanelTitle({ icon:Icon, children, note, aside }: {icon:typeof Activity;children:ReactNode;note:string;aside?:ReactNode}) {
  return <header className="da-panel-heading"><div><h2><Icon size={17} strokeWidth={1.7} aria-hidden="true"/>{children}</h2><p>{note}</p></div>{aside}</header>
}
function Notice({children,retry}:{children:ReactNode;retry?:()=>void}) {
  return <div className="da-notice" role={retry?'alert':'status'}>{retry ? <CircleAlert size={16}/> : <LoaderCircle size={16}/>}<span>{children}</span>{retry && <button onClick={retry}>Thử lại</button>}</div>
}
function Blank({children}:{children:ReactNode}) { return <div className="da-blank"><ChartColumn size={24} strokeWidth={1.2}/><p>{children}</p></div> }

function BookingRing({rows}:{rows:NamedCount[]}) {
  const total=sum(rows)
  const order=Object.keys(bookingStates)
  const sequence=(s:string)=>order.includes(s)?order.indexOf(s):order.length
  const groups=[...rows].sort((a,b)=>sequence(a.ten)-sequence(b.ten)).map(row=>({ ...row, label:bookingStates[row.ten]?.[0]??row.ten,color:bookingStates[row.ten]?.[1]??'#8299b4' }))
  const segments=groups.flatMap((row,i)=>{
    if (!row.soLuong) return []
    const preceding=sum(groups.slice(0,i))
    return [`${row.color} ${100*preceding/total}% ${100*(preceding+row.soLuong)/total}%`]
  })
  return <><div className="da-mix-body"><div className="da-donut" role="img" aria-label={`${num(total)} yêu cầu tham gia`} style={segments.length?{background:`conic-gradient(from -90deg, ${segments.join(',')})`}:undefined}><div><strong>{num(total)}</strong><span>YÊU CẦU</span></div></div>
    {total>0 ? <ul className="da-key">{groups.map(row=><li key={row.ten}><i style={{background:row.color}}/><div>{row.label}<small>{percent.format(100*row.soLuong/total)}%</small></div><b>{num(row.soLuong)}</b></li>)}</ul> : <p className="da-zero">Chưa có yêu cầu trong kỳ này.</p>}</div>
    <div className="da-strip-note"><span className="da-dot" style={{background:palette[2]}}/>Chờ đối tác xác nhận<strong>{num(rows.find(x=>x.ten==='CHO_XAC_NHAN')?.soLuong??0)} yêu cầu</strong></div></>
}

function Ranking({rows}:{rows:NamedCount[]}) {
  const [all,setAll]=useState(false)
  if(!rows.length) return <Blank>Chưa có di sản ghi nhận check-in trong kỳ.</Blank>
  const max=Math.max(...rows.map(row=>row.soLuong),1)
  return <><ol className="da-bars">{(all?rows:rows.slice(0,5)).map((row,i)=><li key={`${i}:${row.ten}`}><span>{String(i+1).padStart(2,'0')}</span><div><div><span>{row.ten}</span><b>{num(row.soLuong)}</b></div><div className="da-bar-track" aria-hidden="true"><i style={{width:`${100*row.soLuong/max}%`,background:palette[i%palette.length]}}/></div></div></li>)}</ol>
    {rows.length>5 && <button className="da-more" onClick={()=>setAll(!all)} aria-expanded={all}>{all?'Thu gọn':`Xem đủ ${rows.length} di sản`}{all?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</button>}</>
}

function DetailTable({title,headers,rows}:{title:string;headers:string[];rows:(string|number)[][]}) {
  return <div className="da-table-wrap" tabIndex={0} role="region" aria-label={title}><table><caption>{title}</caption><thead><tr>{headers.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row,i)=><tr key={i}>{row.map((v,j)=>j===0?<th key={j} scope="row">{v}</th>:<td key={j}>{v}</td>)}</tr>) : <tr><td colSpan={headers.length}>Không có bản ghi trong kỳ.</td></tr>}</tbody></table></div>
}

export function AdminOverview() {
  const [params,setParams]=useSearchParams(), [compare,setCompare]=useState(true)
  const custom=params.has('tu')||params.has('den'), requested={tu:params.get('tu')??'',den:params.get('den')??''}
  const invalid=custom?rangeError(requested):''
  const period=periods.find(p=>String(p)===params.get('days'))??30
  const range=custom&&!invalid ? requested : reportRange(today(),period)
  const before=previousRange(range)
  const report=useResource<Report>(endpoint(range)), prior=useResource<Report>(compare&&before?endpoint(before):null), contributions=useResource<ContributionCount[]>(contributionCountsPath)
  const {totals,daily,visits,bookings}=report.data??{}
  const aiCurrent = { label: 'Kỳ đang xem', range: fmtRange(range), totals }
  const aiPrevious = compare && before ? { label: 'Kỳ trước', range: fmtRange(before), totals: prior.data?.totals } : undefined
  const days=dailySeries(daily,range), pastDays=compare&&before?dailySeries(prior.data?.daily,before):undefined
  const volume=days?sum(days):undefined, past=pastDays?sum(pastDays):undefined
  const diff=volume!==undefined&&past!==undefined?volume-past:undefined
  const counts=contributionSnapshot(contributions.data), pending=counts?counts.get('CHO_DUYET')??0:totals?.choDuyet
  const known=contributionStatuses.map(([key,label],i)=>({key,label,count:counts?.get(key)??0,color:[palette[2],palette[3],palette[4],palette[1]][i]}))
  const moderationTotal=counts ? [...counts.values()].reduce((s,n)=>s+n,0) : undefined
  function apply(next:Period|ReportRange) { const q=new URLSearchParams(params); for(const key of ['tu','den','days']) q.delete(key); if(typeof next==='number') q.set('days',String(next)); else {q.set('tu',next.tu);q.set('den',next.den)}setParams(q,{preventScrollReset:true}) }
  const states=useResource<StateCount[]>('/quan-tri/trang-thai')
  const waitingCount=(group:string)=>states.data ? states.data.find(x=>x.nhom===group && x.trangThai==='CHO_DUYET')?.soLuong ?? 0 : undefined
  function refresh(){report.reload();if(compare&&before)prior.reload();contributions.reload();states.reload()}
  const waiting=report.loading?'Đang tải báo cáo…':'Số liệu chưa khả dụng.'
  const incomplete=!!report.data && (!days || !validRows(bookings)||!validRows(visits)||![totals?.taiKhoan,totals?.diSan,totals?.doiTac,totals?.luotHoi,totals?.daLuu].every(isCount))
  return <section className="analytics-dashboard" aria-label="Dashboard phân tích hoạt động">
    <div className="da-heading"><div><span className="da-edition"><Compass size={13}/> DẤU CHÂN DI SẢN <i/> TỔNG QUAN</span><h1>Bảng điều hành</h1></div><div className="da-system" aria-label="Quy mô hệ thống hiện tại">{[
      {text:'Tài khoản',value:totals?.taiKhoan,to:'/quan-tri/tai-khoan',Icon:UsersRound}, {text:'Di sản công khai',value:totals?.diSan,to:'/quan-tri/noi-dung',Icon:Landmark}, {text:'Đối tác hoạt động',value:totals?.doiTac,to:'/quan-tri/don-vi',Icon:Handshake}
    ].map(({text,value,to,Icon})=><Link key={to} to={to} title={`${text} hiện tại`}><span><Icon size={14}/>{text}</span><strong>{num(value)}</strong></Link>)}</div></div>
    <nav className="adm-inbox" aria-label="Chờ duyệt hiện tại">
      <strong><Inbox size={18}/>Chờ duyệt</strong>
      <Link to={queueLink('CHO_DUYET')}>Đóng góp <b>{num(pending)}</b><ArrowRight size={15}/></Link>
      <Link to="/quan-tri/doi-tac?trangThai=CHO_DUYET">Hồ sơ đối tác <b>{num(waitingCount('doi-tac'))}</b><ArrowRight size={15}/></Link>
      <Link to="/quan-tri/noi-dung?loai=trai-nghiem&trangThai=CHO_DUYET">Trải nghiệm <b>{num(waitingCount('trai-nghiem'))}</b><ArrowRight size={15}/></Link>
    </nav>
    {states.error && <Notice retry={states.reload}>{states.error}</Notice>}
    <div className="da-toolbar"><div className="da-date-caption"><CalendarDays size={16}/><strong>{fmtRange(range)}</strong><span>UTC+7</span></div><div className="da-toolbar-right"><RangePicker range={range} active={custom&&!invalid?undefined:period} apply={apply}/><button className="da-refresh" onClick={refresh} title="Làm mới số liệu" aria-label="Làm mới số liệu"><RefreshCw size={16}/></button></div></div>
    {invalid && <div className="da-notice" role="alert"><CircleAlert size={16}/><span>{invalid} Đang hiển thị kỳ {period} ngày.</span><button onClick={()=>apply(period)}>Đặt lại</button></div>}
    {(report.loading || report.error || incomplete) && <Notice retry={report.loading?undefined:report.reload}>{report.error??(incomplete?'Một số chỉ số chưa khả dụng.':'Đang tải báo cáo…')}</Notice>}
    <div className="da-primary-grid"><section className="da-panel da-trend"><PanelTitle icon={Activity} note="Lượt check-in theo ngày tại các điểm di sản" aside={<label className="da-compare"><input type="checkbox" checked={compare&&!!before} disabled={!before} onChange={e=>setCompare(e.target.checked)}/>Kỳ trước</label>}>Xu hướng ghé thăm</PanelTitle>
      {days ? <><div className="da-volume"><strong>{num(volume)}</strong><span>lượt check-in</span>{diff!==undefined && <small className={diff<0?'down':'up'} title={`So với ${fmtRange(before!)}`} >{diff<0?<ArrowDownRight size={13}/>:diff>0?<ArrowUpRight size={13}/>:<Minus size={13}/>} {diff<0?'−':diff>0?'+':''}{num(Math.abs(diff))} lượt so với kỳ trước</small>}</div>
        <VisitTrend days={days} previous={pastDays}/><div className="da-legend"><span><i/>Kỳ đang xem</span>{pastDays&&before&&<span title={fmtRange(before)}><i/>Kỳ trước · {displayDay(before.tu)}–{displayDay(before.den)}</span>}</div>{volume===0 && <p className="da-chart-note">Chưa ghi nhận check-in trong kỳ.</p>}</> : <Blank>{waiting}</Blank>}
      {compare&&before&&(prior.loading||prior.error||(prior.data&&!pastDays)) && <Notice retry={prior.loading?undefined:prior.reload}>{prior.loading?'Đang tải kỳ so sánh…':'Chưa tải được dữ liệu kỳ trước.'}</Notice>}
    </section><section className="da-panel da-bookings"><PanelTitle icon={Layers3} note="Trạng thái của các yêu cầu được tạo trong kỳ">Cơ cấu đặt trải nghiệm</PanelTitle>{validRows(bookings)?<BookingRing rows={bookings}/>:<Blank>{waiting}</Blank>}</section></div>
    <div className="da-secondary-grid"><section className="da-panel da-rank"><PanelTitle icon={MapPin} note="Xếp hạng theo lượt check-in trong kỳ" aside={<span className="da-tag">TOP 10</span>}>Di sản nổi bật</PanelTitle>{validRows(visits)?<Ranking key={range.tu+range.den} rows={visits}/>:<Blank>{waiting}</Blank>}</section>
      <section className="da-panel da-community"><PanelTitle icon={Inbox} note="Phân bổ theo trạng thái hiện tại · mọi thời điểm">Đóng góp cộng đồng</PanelTitle>{counts ? <><div className="da-community-total"><strong>{num(moderationTotal)}</strong><span>bài đóng góp</span></div><div className="da-stack" aria-hidden="true">{known.filter(x=>x.count).map(x=><i key={x.key} style={{width:`${100*x.count/moderationTotal!}%`,background:x.color}}/>)}</div><ul className="da-states">{known.map(x=><li key={x.key}><Link to={queueLink(x.key)}><i style={{background:x.color}}/>{x.label}<b>{num(x.count)}</b><ArrowUpRight size={13}/></Link></li>)}</ul></> : <Notice retry={contributions.loading?undefined:contributions.reload}>{contributions.loading?'Đang tải đóng góp…':contributions.error??'Chưa tải được các trạng thái.'}</Notice>}
        <Link className="da-queue" to={queueLink('CHO_DUYET')}>Xem hàng chờ{isCount(pending)?` (${num(pending)})`:''}<ArrowRight size={14}/></Link></section>
      <section className="da-panel da-ai"><PanelTitle icon={ChartNoAxesColumnIncreasing} note="Lượt hỏi và hành trình lưu từ AI · theo kỳ">Hành trình từ AI</PanelTitle>
        <AiActivityChart current={aiCurrent} previous={aiPrevious} loadingPrevious={!!aiPrevious&&prior.loading}/>
        {aiPrevious && (prior.error || (prior.data && ![prior.data.totals?.luotHoi,prior.data.totals?.daLuu].every(isCount))) && <Notice retry={prior.reload}>Chưa tải được số liệu AI kỳ trước.</Notice>}
      </section></div>
    <details className="da-detail"><summary><Table2 size={17}/><b>Bảng số liệu chi tiết</b><span>Trong kỳ báo cáo</span><ChevronDown size={15}/></summary><div className="da-tables">
      {days && <DetailTable title="Check-in theo ngày" headers={['Ngày','Check-in',...(pastDays?['Ngày kỳ trước','Check-in kỳ trước']:[])]} rows={days.map((x,i)=>[displayDay(x.ngay,true),num(x.soLuong),...(pastDays?[displayDay(pastDays[i].ngay,true),num(pastDays[i].soLuong)]:[])])}/>}
      {validRows(visits)&&<DetailTable title="Di sản có nhiều check-in" headers={['Di sản','Lượt']} rows={visits.map(x=>[x.ten,num(x.soLuong)])}/>}
      {validRows(bookings)&&<DetailTable title="Yêu cầu tham gia" headers={['Trạng thái','Số lượng']} rows={bookings.map(x=>[bookingStates[x.ten]?.[0]??x.ten,num(x.soLuong)])}/>}
      <DetailTable title="Hoạt động AI theo kỳ" headers={['Khoảng ngày', 'Lượt hỏi trợ lý', 'Hành trình đã lưu từ AI']}
        rows={(aiPrevious ? [aiCurrent, aiPrevious] : [aiCurrent]).map(s=>[`${s.label} · ${s.range}`,num(s.totals?.luotHoi),num(s.totals?.daLuu)])}/>
      {!report.data && <p>{waiting}</p>}</div></details>
    <p className="da-footnote"><ClipboardList size={13}/> Các biểu đồ hoạt động dùng ngày Việt Nam. Quy mô hệ thống và đóng góp phản ánh trạng thái hiện tại.</p>
  </section>
}
