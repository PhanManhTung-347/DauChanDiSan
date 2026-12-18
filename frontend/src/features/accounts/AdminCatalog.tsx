import { useLayoutEffect, useRef, useState } from 'react'
import { api } from '../../shared/api'
import { fold as searchText } from './adminSearch'
import { useAction, useResource } from '../../shared/hooks'
import { Empty, Feedback, LoadState, PageTitle } from '../../shared/ui'

const path = '/quan-tri/di-san/danh-muc'
const tabs = [
  { key: 'tinhThanh', route: 'tinh-thanh', label: 'Tỉnh thành' },
  { key: 'loaiDiSan', route: 'loai-di-san', label: 'Loại di sản' },
  { key: 'chuDe', route: 'chu-de', label: 'Chủ đề' },
] as const

type Tab = typeof tabs[number]
type CatalogRow = { id: number; ma: string; ten: string; moTa: string | null; hoatDong: boolean }
type Catalogs = Record<Tab['key'], CatalogRow[]>
const blank: CatalogRow = { id: 0, ma: '', ten: '', moTa: null, hoatDong: true }

function CatalogEditor({ tab, row, close, saved }: {
  tab: Tab; row: CatalogRow; close: () => void; saved: (name: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const action = useAction()
  const [active, setActive] = useState(row.hoatDong)
  const disabling = tab.key === 'tinhThanh' && row.hoatDong && !active
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  return <dialog ref={dialog} className="surface admin-revoke-dialog" aria-labelledby="catalog-editor-title"
    onCancel={event => { event.preventDefault(); if (!action.busy) close() }}>
    <form className="form-stack" onSubmit={event => {
      event.preventDefault()
      if (action.busy) return
      const form = new FormData(event.currentTarget)
      const ten = String(form.get('ten') ?? '').trim()
      const moTa = String(form.get('moTa') ?? '').trim() || null
      void action.run(async () => {
        if (!ten) throw Error('Vui lòng nhập tên.')
        const url = `${path}/${tab.route}` + (row.id ? `/${row.id}` : '')
        await api(url, row.id ? 'PUT' : 'POST', { ten, moTa, hoatDong: active })
        saved(ten)
      }, '')
    }}>
      <h2 id="catalog-editor-title">{row.id ? 'Chỉnh sửa' : 'Thêm'} {tab.label.toLowerCase()}</h2>
      <label>Tên {tab.label.toLowerCase()}
        <input name="ten" required maxLength={100} defaultValue={row.ten} disabled={action.busy} />
      </label>
      {tab.key === 'loaiDiSan' && <label>Mô tả (không bắt buộc, tối đa 500 ký tự)
        <textarea name="moTa" rows={4} maxLength={500} defaultValue={row.moTa ?? ''} disabled={action.busy} />
      </label>}
      {tab.key === 'tinhThanh' && <label>Trạng thái
        <select value={String(active)} onChange={e => setActive(e.target.value === 'true')} disabled={action.busy}>
          <option value="true">Hoạt động</option><option value="false">Ngừng hoạt động</option>
        </select>
      </label>}
      {disabling && <>
        <p className="admin-note" role="alert" id="catalog-warning">Khi tỉnh thành ngừng hoạt động, các di sản và trải nghiệm tại đây sẽ không còn hiển thị công khai. Du khách sẽ không thể check-in tại các di sản này. Dữ liệu vẫn được giữ lại.</p>
        <label className="check"><input type="checkbox" required disabled={action.busy} aria-describedby="catalog-warning" />
          Tôi xác nhận ngừng hoạt động {row.ten || 'tỉnh thành này'}.
        </label>
      </>}
      <Feedback error={action.error} />
      <div className="admin-actions">
        <button type="button" className="button outline" onClick={close} disabled={action.busy}>Hủy</button>
        <button type="submit" className={disabling ? 'button outline admin-danger' : 'button primary'} disabled={action.busy}>
          {action.busy ? 'Đang lưu…' : disabling ? 'Lưu và ngừng hoạt động' : 'Lưu thay đổi'}
        </button>
      </div>
    </form>
  </dialog>
}

export function AdminCatalog() {
  const list = useResource<Catalogs>(path)
  const [tab, setTab] = useState<Tab>(tabs[0])
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<CatalogRow>()
  const [message, setMessage] = useState('')
  const province = tab.key === 'tinhThanh'
  const rows = list.data?.[tab.key]
  const term = searchText(query.trim())
  const filtered = rows?.filter(row => (!status || String(row.hoatDong) === status)
    && (searchText(row.ten).includes(term) || searchText(row.ma).includes(term)))

  function resetFilters() {
    setQuery(''); setStatus('')
  }
  function edit(row: CatalogRow) {
    setMessage(''); setEditing(row)
  }

  return <div className="workspace admin-page">
    <PageTitle eyebrow="QUẢN TRỊ HỆ THỐNG" title="Danh mục di sản" text="Quản lý tỉnh thành, loại di sản và chủ đề dùng trong hồ sơ di sản." />
    <nav className="admin-tabs" aria-label="Nhóm danh mục">
      {tabs.map(item => <button key={item.key} type="button" aria-pressed={item === tab} className={item === tab ? 'active' : ''}
        onClick={() => { setTab(item); resetFilters(); setMessage('') }}>{item.label}</button>)}
    </nav>
    <section className="surface admin-panel" aria-labelledby="catalog-title">
      <div className="admin-section-heading">
        <h2 id="catalog-title">{tab.label}</h2>
        {rows && <span className="admin-count" role="status">{filtered?.length} / {rows.length} mục</span>}
      </div>
      <div className="admin-toolbar">
        <label className="admin-search">Tìm theo tên
          <input type="search" value={query} placeholder={`Nhập tên ${tab.label.toLowerCase()}…`} onChange={e => setQuery(e.target.value)} />
        </label>
        {province && <label>Trạng thái<select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Tất cả trạng thái</option><option value="true">Hoạt động</option><option value="false">Ngừng hoạt động</option>
        </select></label>}
        {(query || status) && <button type="button" className="button quiet" onClick={resetFilters}>Xóa bộ lọc</button>}
        <button type="button" className="button primary" disabled={!rows} onClick={() => edit(blank)}>Thêm {tab.label.toLowerCase()}</button>
      </div>
      <Feedback message={message} />
      <LoadState {...list} retry={list.reload} />
      {filtered?.length === 0 && <Empty title={rows?.length ? 'Không có mục phù hợp với bộ lọc.' : 'Danh mục chưa có dữ liệu.'} />}
      {!!filtered?.length && <div className="table-wrap"><table className="admin-responsive-table">
        <caption className="admin-visually-hidden">Danh sách {tab.label.toLowerCase()}</caption>
        <thead><tr><th scope="col">Tên</th>
          {province && <th scope="col">Trạng thái</th>}
          {tab.key === 'loaiDiSan' && <th scope="col">Mô tả</th>}
          <th scope="col">Thao tác</th>
        </tr></thead>
        <tbody>{filtered.map(row => <tr key={row.id}>
          <td><strong>{row.ten}</strong></td>
          {province && <td data-label="Trạng thái"><span className={'admin-status ' + (row.hoatDong ? 'is-active' : 'is-inactive')}>
            {row.hoatDong ? 'Hoạt động' : 'Ngừng hoạt động'}
          </span></td>}
          {tab.key === 'loaiDiSan' && <td data-label="Mô tả"><span>{row.moTa || '—'}</span></td>}
          <td data-label="Thao tác"><button type="button" className="button outline" aria-label={`Chỉnh sửa ${row.ten}`} onClick={() => edit(row)}>Chỉnh sửa</button></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
    {editing && <CatalogEditor tab={tab} row={editing} close={() => setEditing(undefined)} saved={name => {
      setMessage(`Đã ${editing.id ? 'cập nhật' : 'thêm'} ${tab.label.toLowerCase()} “${name}”.`)
      setEditing(undefined); resetFilters(); list.reload()
    }} />}
  </div>
}
