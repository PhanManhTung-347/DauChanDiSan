type Props = {page:number;total:number;size:number;change:(page:number)=>void;label:string}
export function Pager({page,total,size,change,label}:Props) {
  const last=Math.max(1,Math.ceil(total/size))
  if(last===1 && page===1) return null
  return <nav className="pager" aria-label={label}><button type="button" className="button quiet" disabled={page<=1} onClick={()=>change(Math.max(1,page-1))}>Trang trước</button>
    <span>Trang {page} / {last}</span><button type="button" className="button quiet" disabled={page>=last} onClick={()=>change(page+1)}>Trang sau</button></nav>
}
