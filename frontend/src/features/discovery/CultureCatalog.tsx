import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, MapPin, PencilLine, Plus, Search } from 'lucide-react'
import { qs } from '../../shared/api'
import { money } from '../../shared/format'
import { useResource } from '../../shared/hooks'
import { Pager } from '../../shared/Pager'
import { Cover, Empty, Feedback, LoadState, ProtectedPhoto, Status } from '../../shared/ui'
import { vietmapLiveUrl } from '../../shared/vietmapBaseLayer'
import type { Catalog, Heritage, HeritageDetail, Page } from '../../shared/types'
import { StoryText } from './HeritageReading'
import { HeritageStudio } from './HeritageStudio'
import { HeritageAlbum } from './HeritageAlbum'
import { Hours, Sources, Reviews } from './CultureSections'
import './moderation.css'
import './culture.css'

export type Entry = Heritage & { trangThai: string; phienBan: string; giaVeThamKhao?: number; thoiLuongPhut?: number }
export type RecordData = Omit<HeritageDetail, 'diSan' | 'tuLieu'> & {
  diSan: Entry; chuDeIds: number[]; tuLieu: (HeritageDetail['tuLieu'][number] & { congKhai: boolean; nguoiDuyetId?: number })[]
}
const tabs = ['Hồ sơ', 'Giờ tham quan', 'Thư viện', 'Tư liệu', 'Đánh giá'] as const
type Section = typeof tabs[number] | 'Sửa'
const endpoint = '/quan-tri/di-san'

function Portrait({ row }: { row: Entry }) {
  return row.trangThai !== 'CONG_KHAI' && row.anhBiaPath?.startsWith('users/')
    ? <ProtectedPhoto path={row.anhBiaPath} alt="" /> : <Cover slug={row.slug} path={row.anhBiaPath} alt="" />
}

export function CultureCatalog() {
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('')
  const [params] = useSearchParams()
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [selected, select] = useState<number | undefined>(() => Number(params.get('id')) || undefined)
  const [section, setSection] = useState<Section>('Hồ sơ')
  const [notice, setNotice] = useState('')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const catalog = useResource<Catalog>('/di-san/danh-muc')
  const list = useResource<Page<Entry>>(endpoint + qs({ trang: page, q: search.trim(), trangThai: filter }))
  const id = selected ?? list.data?.muc[0]?.diSanId
  const detail = useResource<RecordData>(id ? `${endpoint}/${id}` : null)
  const data = detail.data, row = data?.diSan
  const province = (entry: Entry) => catalog.data?.tinhThanh.find(x => x.tinhThanhId === entry.tinhThanhId)?.ten
  useEffect(() => {
    if (!dirty && !busy) return
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty, busy])

  function canLeave() {
    if (busy || (dirty && !window.confirm('Bạn có thay đổi chưa lưu. Bỏ thay đổi và tiếp tục?'))) return false
    setDirty(false); setNotice('')
    return true
  }
  function reset() { select(undefined); setPage(1); setSection('Hồ sơ') }
  function focusPanel() {
    requestAnimationFrame(() => {
      const el = panel.current
      if (el && (innerWidth <= 800 || el.getBoundingClientRect().top < 0)) el.scrollIntoView({ block: 'start' })
    })
  }
  function open(next: number) {
    if (!canLeave()) return
    select(next); setSection(next ? 'Hồ sơ' : 'Sửa'); focusPanel()
  }
  function saved(key: number) {
    setDirty(false); reset(); setFilter(''); setSearch(''); select(key)
    list.reload(); detail.reload(); focusPanel()
    setNotice(id ? 'Đã lưu hồ sơ di sản.' : 'Đã tạo bản nháp. Kiểm tra hồ sơ trước khi công khai.')
  }
  return <div className="ct-mod-page culture">
    <header className="mod-heading"><h1>Di sản và đánh giá</h1>
      <button className="button primary" disabled={busy || id === 0} onClick={() => open(0)}><Plus size={17}/> Tạo di sản</button>
    </header>
    <LoadState {...catalog} retry={catalog.reload}/>
    <div className="mod-grid">
      <section className="mod-inbox" aria-label="Danh sách di sản">
        <div className="cu-filters">
          <label><Search size={17}/><input type="search" aria-label="Tìm di sản" placeholder="Tìm tên di sản…" value={search} disabled={busy}
            onChange={e => { if (canLeave()) { reset(); setSearch(e.target.value) } }}/></label>
          <div><select aria-label="Lọc trạng thái" value={filter} disabled={busy} onChange={e => { if (canLeave()) { reset(); setFilter(e.target.value) } }}>
            <option value="">Tất cả trạng thái</option><option value="CONG_KHAI">Công khai</option><option value="NHAP">Bản nháp</option><option value="AN">Đang ẩn</option>
          </select>{list.data && <small>{list.data.tong} hồ sơ</small>}</div>
        </div>
        <LoadState {...list} retry={list.reload}/>
        <div className="mod-list">
          {list.data?.muc.map(x => <button key={x.diSanId} className="mod-row cu-row" aria-pressed={x.diSanId === id} disabled={busy} onClick={() => x.diSanId === id ? focusPanel() : open(x.diSanId)}>
            <Portrait row={x}/><span><strong>{x.ten}</strong><small>{province(x)}<Status value={x.trangThai}/></small></span>
          </button>)}
        </div>
        {list.data && <Pager page={page} total={list.data.tong} size={list.data.kichThuoc} label="Phân trang di sản" change={p => { if (canLeave()) { reset(); setPage(p) } }}/>}
      </section>
      <section className="mod-detail cu-panel" aria-label="Hồ sơ di sản" ref={panel}>
        <Feedback message={notice}/>
        <LoadState {...detail} retry={detail.reload}/>
        {list.data?.tong === 0 && id === undefined && <Empty title="Không tìm thấy di sản phù hợp."><button className="button quiet" onClick={() => { setSearch(''); setFilter(''); reset() }}>Xóa bộ lọc</button></Empty>}
        {id === 0 && <h2>Tạo bản nháp di sản</h2>}
        {data && row && <>
          <div className="cu-summary">
            <div className="mod-meta"><Status value={row.trangThai}/>
              {row.trangThai === 'CONG_KHAI' && <Link className="text-link" to={`/di-san/${row.slug}`} target="_blank" rel="noreferrer">Xem trang công khai <ArrowUpRight size={15}/></Link>}
            </div>
            <h2>{row.ten}</h2><p><MapPin size={15}/>{province(row)} · {catalog.data?.loaiDiSan.find(x => x.loaiDiSanId === row.loaiDiSanId)?.ten}</p>
          </div>
          <nav className="cu-tabs" aria-label="Mục biên tập">{tabs.map(t => <button key={t} aria-pressed={section === t || (section === 'Sửa' && t === 'Hồ sơ')} disabled={busy}
            onClick={() => { if (t !== section && canLeave()) setSection(t) }}>{t}</button>)}</nav>
          {section === 'Hồ sơ' && <>
            <div className="cu-cover"><Portrait row={row}/></div>
            <div className="cu-line"><h3>Thông tin di sản</h3><button className="button outline" onClick={() => { setNotice(''); setSection('Sửa') }}><PencilLine size={15}/> Chỉnh sửa</button></div>
            <p>{row.tomTat}</p>
            <dl className="cu-facts">
              <div><dt>Vé tham khảo</dt><dd>{row.giaVeThamKhao == null ? 'Chưa có giá' : money(row.giaVeThamKhao)}</dd></div>
              <div><dt>Thời lượng</dt><dd>{row.thoiLuongPhut ? `${row.thoiLuongPhut} phút` : 'Chưa có'}</dd></div>
              <div><dt>Bán kính check-in</dt><dd>{row.banKinhCheckInM} m</dd></div>
              <div><dt>Sai số GPS</dt><dd>{row.saiSoGpsToiDaM} m</dd></div>
            </dl>
            <p><strong>Địa chỉ:</strong> {row.diaChi}</p>
            <a className="text-link" target="_blank" rel="noreferrer" href={vietmapLiveUrl(row.viDo, row.kinhDo, 17)}>Xem vị trí · {row.viDo}, {row.kinhDo} <ArrowUpRight size={14}/></a>
            {!!data.chuDeIds.length && <p><strong>Chủ đề:</strong> {catalog.data?.chuDe.filter(t => data.chuDeIds.includes(t.chuDeId)).map(t => t.ten).join(', ')}</p>}
            {row.noiDung && <details><summary>Đọc nội dung chi tiết</summary><StoryText text={row.noiDung}/></details>}
          </>}
          {section === 'Giờ tham quan' && <Hours key={id} data={data} reload={detail.reload}/>}
          {section === 'Tư liệu' && <Sources key={id} data={data} reload={detail.reload}/>}
          {section === 'Thư viện' && <HeritageAlbum key={id} id={row.diSanId}/>}
          {section === 'Đánh giá' && <Reviews key={id} id={row.diSanId}/>}
        </>}
        {section === 'Sửa' && catalog.data && (id === 0 || data) && <HeritageStudio key={id} data={data} catalog={catalog.data} onSaved={saved}
          setDirty={setDirty} setBusy={setBusy} cancel={() => { if (canLeave()) { if (!id) select(undefined); else detail.reload(); setSection('Hồ sơ') } }}/>}
      </section>
    </div>
  </div>
}
