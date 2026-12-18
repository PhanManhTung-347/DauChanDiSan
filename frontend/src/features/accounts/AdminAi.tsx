import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowUpRight, Plus, RefreshCw, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, qs } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import { Empty, Feedback, LoadState, PageTitle } from '../../shared/ui'
import { fold } from './adminSearch'
import './admin-ai.css'

const base = '/quan-tri/ai'
const tabs = ['Tổng quan', 'Câu hỏi thường gặp', 'Nguồn dữ liệu', 'Di sản thiếu thông tin'] as const

type Status = { daCauHinh: boolean; cheDo: 'PYTHON' | 'LOCAL'; moHinh?: string }
type Metrics = {
  cauHoi: number; hoiLai: number; thieuDuLieu: number; loi: number
  trungBinhMs: number | null; huuIch: number; khongHuuIch: number
}
type Report = {
  tong: Metrics; theoKy: (Metrics & { ky: string })[]
  theoYDinh: { yDinh: string; cauHoi: number }[]
}
type Faq = {
  faqId: number; cauHoi: string; traLoi: string; urlNguon: string | null; hoatDong: boolean; phienBan: string
}
type Source = {
  loai: 'DI_SAN' | 'TU_LIEU'; nguonId: number; tieuDe: string; diSan: string; tinhThanh: string; slug: string
  hoatDong: boolean; tamDungTheoDiSan: boolean
}
type Gap = { diSanId: number; ten: string; tinhThanh: string; slug: string; thieu: string }

const intents: Record<string, string> = {
  TIM_DI_TICH: 'Tìm di tích', LAP_HANH_TRINH: 'Lập hành trình', LAP_THEO_NGAN_SACH: 'Lập theo ngân sách',
  SUA_HANH_TRINH: 'Sửa hành trình', FAQ: 'Câu hỏi thường gặp', KHAC: 'Khác', UNKNOWN: 'Chưa xác định',
  HUONG_DAN_WEB: 'Hướng dẫn website', HOI_NHIEM_VU: 'Nhiệm vụ và thử thách', TIM_GAN_TOI: 'Tìm địa điểm gần đây',
  HOI_GIO_GIA: 'Giờ mở cửa và giá vé', HOI_VAN_HOA: 'Văn hóa và lịch sử', TIM_TRAI_NGHIEM: 'Tìm trải nghiệm',
  TIM_LUU_TRU: 'Tìm nơi lưu trú', TIM_AN_UONG: 'Tìm quán ăn', XA_GIAO: 'Xã giao',
}
const percent = (n: number, total: number) => total
  ? (n / total).toLocaleString('vi-VN', { style: 'percent', maximumFractionDigits: 1 }) : '—'
const latency = (ms: number | null) => ms == null ? '—' : `${Math.round(ms).toLocaleString('vi-VN')} ms`

function Summary({ data }: { data: Metrics }) {
  const votes = data.huuIch + data.khongHuuIch
  const cards = [
    ['Câu hỏi', data.cauHoi.toLocaleString('vi-VN'), `${data.thieuDuLieu} lượt thiếu dữ liệu`],
    ['Tỷ lệ hỏi lại', percent(data.hoiLai, data.cauHoi), `${data.hoiLai} lượt hỏi lại`],
    ['Đánh giá hữu ích', percent(data.huuIch, votes), `${data.huuIch} / ${votes} đánh giá`],
    ['Độ trễ trung bình', latency(data.trungBinhMs), 'Thời gian xử lý câu hỏi'],
    ['Tỷ lệ lỗi', percent(data.loi, data.cauHoi), `${data.loi} lỗi hệ thống`],
  ]
  return <div className="admin-metric-grid">{cards.map(([title, value, note]) =>
    <div key={title} className="surface admin-metric"><span>{title}</span><strong>{value}</strong><small>{note}</small></div>)}</div>
}

function Dashboard() {
  const [period, setPeriod] = useState('NGAY')
  const report = useResource<Report>(`${base}/thong-ke?ky=${period}`)
  const status = useResource<Status>('/ai/trang-thai')
  const data = report.data
  const label = period === 'NGAY' ? 'Ngày' : 'Tháng'
  return <>
    <section className="admin-record-summary" aria-label="Trạng thái mô hình">
      <div><span className="admin-overline">MÔ HÌNH TRỢ LÝ</span>
        <LoadState {...status} retry={status.reload} />
        {status.data && <div className="admin-actions">
          <strong>{status.data.cheDo === 'PYTHON' ? 'Python' : 'Cục bộ'} · {status.data.moHinh || 'Chưa có thông tin phiên bản'}</strong>
          <span className={`admin-status ${status.data.daCauHinh ? 'is-active' : 'is-inactive'}`}>
            {status.data.daCauHinh ? 'Đã cấu hình' : 'Chưa cấu hình'}</span>
        </div>}
      </div>
      <div className="admin-actions"><select aria-label="Kỳ thống kê" value={period} onChange={e => setPeriod(e.target.value)}>
        <option value="NGAY">30 ngày gần nhất</option><option value="THANG">12 tháng gần nhất</option>
      </select>
        <button className="button outline" type="button" onClick={() => { report.reload(); status.reload() }}>
          <RefreshCw size={15} /> Làm mới</button>
      </div>
    </section>
    <LoadState {...report} retry={report.reload} />
    {data && <>
      <Summary data={data.tong} />
      <section className="surface admin-panel">
        <div className="admin-section-heading"><h2>Câu hỏi theo ý định</h2></div>
        {!data.theoYDinh.length ? <p className="admin-empty-copy">Chưa ghi nhận câu hỏi trong kỳ này.</p>
          : <ul className="ai-intents">{data.theoYDinh.map(row => <li key={row.yDinh}>
            <span>{intents[row.yDinh] ?? row.yDinh.replaceAll('_', ' ')}</span>
            <progress aria-label={row.yDinh} value={row.cauHoi} max={data.tong.cauHoi} />
            <strong>{row.cauHoi} · {percent(row.cauHoi, data.tong.cauHoi)}</strong>
          </li>)}</ul>}
      </section>
      <section className="surface admin-panel">
        <div className="admin-section-heading"><div><h2>Hoạt động theo {label.toLowerCase()}</h2>
          <p>Chỉ hiển thị kỳ có dữ liệu, theo giờ Việt Nam (UTC+7). Đánh giá được tính theo thời điểm gửi lần đầu.</p>
        </div></div>
        {!data.theoKy.length ? <p className="admin-empty-copy">Chưa có hoạt động trong kỳ này.</p>
          : <div className="table-wrap"><table className="admin-responsive-table ai-periods">
            <thead><tr>{[label, 'Câu hỏi', 'Hỏi lại', 'Thiếu dữ liệu', 'Hữu ích', 'Không hữu ích', 'Độ trễ TB', 'Lỗi'].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
            <tbody>{data.theoKy.map(row => <tr key={row.ky}>
              <td><strong>{row.ky.split('-').reverse().join('/')}</strong></td><td data-label="Câu hỏi">{row.cauHoi}</td>
              <td data-label="Hỏi lại">{row.hoiLai} ({percent(row.hoiLai, row.cauHoi)})</td>
              <td data-label="Thiếu dữ liệu">{row.thieuDuLieu}</td><td data-label="Hữu ích">{row.huuIch}</td>
              <td data-label="Không hữu ích">{row.khongHuuIch}</td><td data-label="Độ trễ TB">{latency(row.trungBinhMs)}</td>
              <td data-label="Lỗi">{row.loi}</td>
            </tr>)}</tbody>
          </table></div>}
      </section>
    </>}
    <p className="admin-note"><ShieldCheck size={17} /> Báo cáo chỉ hiển thị số liệu tổng hợp. Quản trị viên không xem được nội dung trò chuyện, danh tính hay vị trí cá nhân tại đây.</p>
  </>
}

function FaqDialog({ faq, deleting, close }: { faq?: Faq; deleting: boolean; close: (message?: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const action = useAction()
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const title = deleting ? 'Xóa câu hỏi' : faq ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi'
  return <dialog className="surface admin-revoke-dialog ai-editor" ref={ref} aria-labelledby="ai-editor-title"
    onCancel={e => { e.preventDefault(); if (!action.busy) close() }}>
    <form className="form-stack" onSubmit={event => {
      event.preventDefault()
      if (action.busy) return
      const form = new FormData(event.currentTarget)
      const text = (field: string) => String(form.get(field) ?? '').trim()
      void action.run(async () => {
        if (deleting && faq) {
          await api(`${base}/faq/${faq.faqId}${qs({ phienBan: faq.phienBan })}`, 'DELETE')
          close('Đã xóa câu hỏi.')
          return
        }
        if (!text('cauHoi') || !text('traLoi')) throw Error('Hãy nhập đầy đủ câu hỏi và câu trả lời.')
        await api(faq ? `${base}/faq/${faq.faqId}` : `${base}/faq`, faq ? 'PUT' : 'POST', {
          cauHoi: text('cauHoi'), traLoi: text('traLoi'), urlNguon: text('urlNguon') || null,
          hoatDong: form.has('hoatDong'), phienBan: faq?.phienBan,
        })
        close('Đã lưu câu hỏi.')
      }, '')
    }}>
      <h2 id="ai-editor-title">{title}</h2>
      {deleting ? <><strong>{faq?.cauHoi}</strong><p className="admin-note">Câu hỏi và câu trả lời sẽ bị xóa vĩnh viễn. Bạn có thể tắt câu hỏi thay vì xóa.</p></>
        : <>
          <label>Câu hỏi<input required name="cauHoi" maxLength={300} defaultValue={faq?.cauHoi} disabled={action.busy} /></label>
          <label>Câu trả lời<textarea required name="traLoi" rows={6} maxLength={2000} defaultValue={faq?.traLoi} disabled={action.busy} /></label>
          <label>URL nguồn (không bắt buộc)<input name="urlNguon" type="url" placeholder="https://…" maxLength={1000} defaultValue={faq?.urlNguon ?? ''} disabled={action.busy} /></label>
          <label className="check"><input type="checkbox" name="hoatDong" defaultChecked={faq?.hoatDong ?? true} disabled={action.busy} />Cho phép trợ lý dùng câu trả lời này</label>
        </>}
      <Feedback error={action.error} />
      <div className="admin-actions">
        <button type="button" className="button outline" disabled={action.busy} onClick={() => close()}>Hủy</button>
        <button type="submit" className={deleting ? 'button outline admin-danger' : 'button primary'} disabled={action.busy}>
          {action.busy ? 'Đang xử lý…' : deleting ? 'Xác nhận xóa' : 'Lưu câu hỏi'}</button>
      </div>
    </form>
  </dialog>
}

function Active({ value }: { value: boolean }) {
  return <span className={`admin-status ${value ? 'is-active' : 'is-inactive'}`}>{value ? 'Đang bật' : 'Đã tắt'}</span>
}

function Listing<T>({ rows, headers, render, search, children, note }: {
  rows?: T[]; headers: string[]; render: (row: T) => ReactNode; search: (row: T) => string; children?: ReactNode; note?: string
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const term = fold(query)
  const filtered = rows?.filter(row => !term || fold(search(row)).includes(term)) ?? []
  const size = 15
  const pages = Math.ceil(filtered.length / size)
  const current = Math.min(page, pages || 1)
  return <>
    {note && <p className="admin-note">{note}</p>}
    <div className="admin-toolbar" onChange={() => setPage(1)}>
      <label className="admin-search">Tìm kiếm<input type="search" value={query} placeholder="Nhập từ khóa…" onChange={e => setQuery(e.target.value)} /></label>
      {children}
    </div>
    {rows && (!filtered.length ? <Empty title="Không có dữ liệu phù hợp." /> : <>
      <div className="table-wrap"><table className="admin-responsive-table">
        <thead><tr>{headers.map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
        <tbody>{filtered.slice((current - 1) * size, current * size).map(render)}</tbody>
      </table></div>
      <div className="admin-pagination"><span role="status">{filtered.length} mục · Trang {current} / {pages}</span>
        {pages > 1 && <div><button type="button" className="button outline" disabled={current === 1} onClick={() => setPage(current - 1)}>Trước</button>
          <button type="button" className="button outline" disabled={current === pages} onClick={() => setPage(current + 1)}>Sau</button></div>}
      </div>
    </>)}
  </>
}

function ActiveFilter({ value, change }: { value: string; change: (next: string) => void }) {
  return <label>Trạng thái<select value={value} onChange={e => change(e.target.value)}>
    <option value="">Tất cả trạng thái</option><option value="true">Đang bật</option><option value="false">Đã tắt</option>
  </select></label>
}

function Faqs() {
  const list = useResource<Faq[]>(`${base}/faq`)
  const [filter, setFilter] = useState('')
  const [editor, setEditor] = useState<{ faq?: Faq; deleting: boolean }>()
  const [message, setMessage] = useState('')
  return <section className="surface admin-panel">
    <div className="admin-section-heading"><h2>Câu hỏi thường gặp</h2>
      <button className="button primary" type="button" onClick={() => setEditor({ deleting: false })}><Plus size={16} /> Thêm câu hỏi</button>
    </div>
    <Feedback message={message} />
    <LoadState {...list} retry={list.reload} />
    <Listing rows={list.data?.filter(faq => !filter || String(faq.hoatDong) === filter)} headers={['Câu hỏi và trả lời', 'Trạng thái', 'Thao tác']}
      search={faq => `${faq.cauHoi} ${faq.traLoi} ${faq.urlNguon ?? ''}`} render={faq => <tr key={faq.faqId}>
        <td><details className="ai-answer"><summary>{faq.cauHoi}</summary><p>{faq.traLoi}</p>
          {faq.urlNguon && /^https?:\/\//i.test(faq.urlNguon) && <a href={faq.urlNguon} target="_blank" rel="noreferrer">{faq.urlNguon} <ArrowUpRight size={13} /></a>}
        </details></td>
        <td data-label="Trạng thái"><Active value={faq.hoatDong} /></td>
        <td data-label="Thao tác"><div className="admin-actions">
          <button className="button outline" type="button" onClick={() => setEditor({ faq, deleting: false })}>Sửa</button>
          <button className="button outline admin-danger" type="button" onClick={() => setEditor({ faq, deleting: true })}>Xóa</button>
        </div></td>
      </tr>}>
      <ActiveFilter value={filter} change={setFilter} />
    </Listing>
    {editor && <FaqDialog {...editor} close={result => { setEditor(undefined); setMessage(result ?? ''); list.reload() }} />}
  </section>
}

function Sources() {
  const list = useResource<Source[]>(`${base}/nguon`)
  const [type, setType] = useState('')
  const [filter, setFilter] = useState('')
  const action = useAction()
  const rows = list.data?.filter(row => (!type || type === row.loai) && (!filter || String(row.hoatDong) === filter))
  return <section className="surface admin-panel">
    <div className="admin-section-heading"><h2>Nguồn dữ liệu</h2></div>
    <Feedback {...action} />
    <LoadState {...list} retry={list.reload} />
    <Listing rows={rows} headers={['Tên nguồn', 'Loại', 'Chỉ mục AI', 'Thao tác']} search={s => `${s.tieuDe} ${s.diSan} ${s.tinhThanh}`}
      note="Tắt di sản cũng tạm dừng các tư liệu thuộc di sản đó. Cài đặt riêng của từng tư liệu được giữ lại. Thay đổi chỉ mục AI không ảnh hưởng đến hiển thị công khai trên website."
      render={row => <tr key={`${row.loai}-${row.nguonId}`}>
        <td><strong>{row.tieuDe}</strong><small><Link to={`/di-san/${row.slug}`}>{row.loai === 'TU_LIEU' && `${row.diSan} · `}{row.tinhThanh} <ArrowUpRight size={12} /></Link></small></td>
        <td data-label="Loại">{row.loai === 'DI_SAN' ? 'Di sản' : 'Tư liệu'}</td>
        <td data-label="Chỉ mục AI"><div><Active value={row.hoatDong} />
          {row.hoatDong && row.tamDungTheoDiSan && <small>Tạm dừng theo di sản</small>}
        </div></td>
        <td data-label="Thao tác"><button type="button" className="button outline" disabled={action.busy}
          aria-label={`${row.hoatDong ? 'Tắt' : 'Bật'} chỉ mục AI cho ${row.tieuDe}`} onClick={() => void action.run(async () => {
            await api(`${base}/nguon/${row.loai}/${row.nguonId}`, 'PUT', { hoatDong: !row.hoatDong })
            list.reload()
          }, `Đã ${row.hoatDong ? 'tắt' : 'bật'} chỉ mục AI cho ${row.tieuDe}.`)}>{row.hoatDong ? 'Tắt' : 'Bật'}</button></td>
      </tr>}>
      <label>Loại nguồn<select value={type} onChange={e => setType(e.target.value)}>
        <option value="">Tất cả loại</option><option value="DI_SAN">Di sản</option><option value="TU_LIEU">Tư liệu</option>
      </select></label>
      <ActiveFilter value={filter} change={setFilter} />
    </Listing>
  </section>
}

function Gaps() {
  const list = useResource<Gap[]>(`${base}/thieu-thong-tin`)
  return <section className="surface admin-panel">
    <div className="admin-section-heading"><h2>Di sản thiếu thông tin</h2>
      <Link className="button outline" to="/kiem-duyet/di-san">Quản lý di sản <ArrowUpRight size={15} /></Link>
    </div>
    <LoadState {...list} retry={list.reload} />
    <Listing rows={list.data} headers={['Di sản công khai', 'Thông tin cần bổ sung']}
      note="Báo cáo kiểm tra hồ sơ công khai, không phân tích nội dung chat. Giá vé bằng 0 được tính là đã có thông tin."
      search={row => `${row.ten} ${row.tinhThanh} ${row.thieu}`} render={row => <tr key={row.diSanId}>
        <td><Link to={`/di-san/${row.slug}`}><strong>{row.ten}</strong> <ArrowUpRight size={13} /></Link><small>{row.tinhThanh}</small></td>
        <td data-label="Thông tin cần bổ sung"><span>{row.thieu}</span></td>
      </tr>} />
  </section>
}

export function AdminAi() {
  const [tab, setTab] = useState<typeof tabs[number]>(tabs[0])
  return <div className="workspace admin-page admin-ai">
    <PageTitle eyebrow="QUẢN TRỊ HỆ THỐNG" title="Trợ lý AI" text="Theo dõi chất lượng trả lời và quản lý dữ liệu tham khảo của trợ lý." />
    <nav className="admin-tabs" aria-label="Quản trị trợ lý AI">{tabs.map(item =>
      <button type="button" aria-pressed={tab === item} className={tab === item ? 'active' : ''} key={item} onClick={() => setTab(item)}>{item}</button>)}</nav>
    {tab === tabs[0] && <Dashboard />}
    {tab === tabs[1] && <Faqs />}
    {tab === tabs[2] && <Sources />}
    {tab === tabs[3] && <Gaps />}
  </div>
}
