import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Camera, CirclePlus, LocateFixed, ScrollText } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, ApiError, qs, upload } from '../../shared/api'
import type { Catalog, Contribution, Heritage, HeritageDetail, Page } from '../../shared/types'
import { Cover, Empty, Feedback, LoadState, PageTitle, ProtectedPhoto, Status } from '../../shared/ui'
import { useAction, useResource } from '../../shared/hooks'
import { vnDate } from '../../shared/format'
import { useSession } from '../accounts/session'
import { position } from '../checkins/position'
import { contributionStatuses } from './contributionStatus'

const moderationPath = '/quan-tri/dong-gop-di-san'
const placePath = (slug: string) => '/di-san/' + encodeURIComponent(slug)
const typeLabel = (row: Contribution) => row.loai === 'DI_SAN_MOI' ? 'Di sản mới' : 'Tư liệu bổ sung'

function PublicationLinks({ row }: { row: Contribution }) {
  if (row.trangThai !== 'DA_DUYET' || !row.diSanCongKhaiId) return null
  if (!row.slugDiSan) return <p>Hồ sơ di sản hiện không còn công khai.</p>
  const path = placePath(row.slugDiSan)
  return <div className="inline">{row.loai === 'DI_SAN_MOI' ? <Link className="text-link" to={path}>Mở hồ sơ di sản</Link> : <>
    <Link className="text-link" to={path + '#tu-lieu'}>Mở mục tư liệu</Link>
    {row.anhPath && <Link className="text-link" to={path + '#thu-vien'}>Mở thư viện ảnh</Link>}
  </>}</div>
}

function LocalPreview({ file }: { file: File }) {
  const preview = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (preview.current) preview.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <figure><figcaption>Ảnh đã chọn: {file.name}</figcaption>
    <img ref={preview} className="review-photo" alt="Ảnh tư liệu chuẩn bị gửi" /></figure>
}

export function ContributionsPage() {
  const [params] = useSearchParams()
  const target = params.get('diSanId')
  const [type, setType] = useState(target ? 'BO_SUNG' : 'DI_SAN_MOI')
  const [heritage, setHeritage] = useState(target ?? '')
  const [coordinates, setCoordinates] = useState({ lat: '', lng: '' })
  const [image, setImage] = useState<File | null>(null)
  const [uploaded, setUploaded] = useState<{ image: File; path: string }>()
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [page, setPage] = useState(1)
  const catalog = useResource<Catalog>(type === 'DI_SAN_MOI' ? '/di-san/danh-muc' : null)
  const places = useResource<Page<Heritage>>(type === 'BO_SUNG' ? '/di-san?kichThuoc=100' : null)
  const options = places.data?.muc ?? []
  const targetOutsideList = type === 'BO_SUNG' && target && places.data && !options.some(x => String(x.diSanId) === target)
  const targetPlace = useResource<Page<Heritage>>(targetOutsideList ? '/di-san' + qs({ diSanId: target, kichThuoc: 1 }) : null)
  const choices = [...options, ...(targetPlace.data?.muc ?? [])]
  const place = choices.find(x => String(x.diSanId) === heritage)
  const mine = useResource<Page<Contribution>>('/dong-gop-di-san/toi' + qs({ trang: page }))
  const action = useAction(), withdrawal = useAction(), location = useAction()
  const imageError = image && (image.size === 0 || image.size > 32 * 1024 * 1024 || (image.type && !['image/jpeg','image/png','image/webp'].includes(image.type)))
    ? 'Chọn ảnh JPEG, PNG hoặc WebP không rỗng, tối đa 32 MiB.' : undefined

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget, f = new FormData(form)
    await action.run(async () => {
      if (imageError) throw Error(imageError)
      if (type === 'BO_SUNG' && !place) throw Error('Hãy chọn một di sản đang công khai.')
      let path: string | undefined
      if (image) {
        path = uploaded?.image === image ? uploaded.path : await upload(image)
        setUploaded({ image, path })
      }
      await api('/dong-gop-di-san', 'POST', {
        maYeuCau: requestId, loai: type, tieuDe: f.get('title'), noiDung: f.get('description'),
        urlNguon: f.get('url') || null, anhPath: path,
        ...(type === 'DI_SAN_MOI' ? { tinhThanhId: Number(f.get('province')), loaiDiSanId: Number(f.get('kind')), diaChi: f.get('address'),
          viDo: Number(coordinates.lat), kinhDo: Number(coordinates.lng) } : { diSanId: place!.diSanId }),
      })
      form.reset(); setCoordinates({ lat: '', lng: '' }); setImage(null); setUploaded(undefined)
      setRequestId(crypto.randomUUID()); setPage(1); mine.reload()
    }, 'Đã gửi cho Ban văn hóa. Bạn có thể theo dõi quyết định ở Bài của tôi.')
  }
  return <><PageTitle eyebrow="TƯ LIỆU CỘNG ĐỒNG" title="Góp một dấu chân" text="Nội dung và ảnh bạn gửi không được đăng lên trang di sản cho đến khi có quyết định duyệt." />
    <div className="detail-columns reverse"><section className="surface"><h2>Gửi đóng góp</h2>
      <form className="form-stack" onSubmit={e => void submit(e)}>
        <label>Loại đóng góp<select disabled={action.busy} value={type} onChange={e => setType(e.target.value)}><option value="DI_SAN_MOI">Đề xuất di sản mới</option><option value="BO_SUNG">Bổ sung di sản đã có</option></select></label>
        {type === 'BO_SUNG' && <><LoadState {...places} retry={places.reload} /><LoadState {...targetPlace} retry={targetPlace.reload} />
          <label>Di sản nhận tư liệu<select value={place ? heritage : ''} disabled={action.busy} onChange={e => setHeritage(e.target.value)} required><option value="">Chọn di sản</option>{choices.map(x => <option key={x.diSanId} value={x.diSanId}>{x.ten}</option>)}</select></label>
          {targetOutsideList && targetPlace.data?.tong === 0 && <p>Di sản trong liên kết không còn công khai. Hãy chọn địa điểm khác.</p>}
          {place && <div className="record"><strong>{place.ten}</strong><p>{place.diaChi} · {place.tinhThanh}</p>
            <Link className="text-link" to={placePath(place.slug)} target="_blank" rel="noreferrer">Đối chiếu hồ sơ gốc (tab mới)</Link></div>}
        </>}
        <label>{type === 'DI_SAN_MOI' ? 'Tên di sản' : 'Tiêu đề tư liệu'}<input name="title" maxLength={200} required /></label>
        {type === 'DI_SAN_MOI' && <><LoadState {...catalog} retry={catalog.reload} />
          <div className="form-grid"><label>Tỉnh, thành<select name="province" required><option value="">Chọn tỉnh, thành</option>{catalog.data?.tinhThanh.map(x => <option value={x.tinhThanhId} key={x.tinhThanhId}>{x.ten}</option>)}</select></label>
            <label>Loại di sản<select name="kind" required><option value="">Chọn loại di sản</option>{catalog.data?.loaiDiSan.map(x => <option value={x.loaiDiSanId} key={x.loaiDiSanId}>{x.ten}</option>)}</select></label></div>
          <label>Địa chỉ<input name="address" required maxLength={250} /></label>
          <div className="form-grid"><label>Vĩ độ<input type="number" required min={-90} max={90} step="any" value={coordinates.lat} onChange={e => setCoordinates(x => ({ ...x, lat: e.target.value }))} /></label>
            <label>Kinh độ<input type="number" required min={-180} max={180} step="any" value={coordinates.lng} onChange={e => setCoordinates(x => ({ ...x, lng: e.target.value }))} /></label></div>
          <button className="button outline" type="button" disabled={location.busy} onClick={() => void location.run(async () => {
            const p = await position(); setCoordinates({ lat: String(p.latitude), lng: String(p.longitude) })
          }, 'Đã điền tọa độ hiện tại.') }><LocateFixed size={16} /> Lấy vị trí hiện tại</button>
          <Feedback error={location.error} message={location.message} />
        </>}
        <label>Nội dung<textarea name="description" required maxLength={1600} rows={5} /></label>
        <label>Nguồn tham khảo (tùy chọn)<input name="url" type="url" maxLength={1000} placeholder="https://…" /></label>
        <label><span className="inline"><Camera size={17} /> Ảnh tư liệu (tùy chọn)</span><input type="file" disabled={action.busy} accept="image/jpeg,image/png,image/webp" onChange={e => { setImage(e.target.files?.[0] ?? null); setUploaded(undefined) }} />
          <small>JPEG, PNG hoặc WebP · tối đa 32 MiB. Chỉ gửi ảnh bạn có quyền công bố.</small></label>
        <Feedback error={imageError} />{image && !imageError && <LocalPreview file={image} />}
        <button className="button primary" disabled={action.busy || !!imageError || (type === 'BO_SUNG' && !place)}><CirclePlus size={17} /> {action.busy ? 'Đang gửi…' : 'Gửi kiểm duyệt'}</button>
        <Feedback error={action.error} message={action.message} />
      </form>
    </section><aside className="surface"><h2><ScrollText size={21} /> Bài của tôi</h2>
      <button type="button" className="button quiet" onClick={mine.reload}>Cập nhật trạng thái</button>
      <LoadState {...mine} retry={mine.reload} /><Feedback error={withdrawal.error} message={withdrawal.message} />
      {mine.data?.muc.map(row => <article className="record" key={row.dongGopId}><Status value={row.trangThai} /><h3>{row.tieuDe}</h3><p>#{row.dongGopId} · {vnDate(row.taoLucUtc)} · {typeLabel(row)}{row.anhPath && ' · Có ảnh'}</p>
        <SubmittedDetails row={row} /><PublicationLinks row={row} />{row.lyDo && <p>Lý do từ chối: {row.lyDo}</p>}{row.trangThai === 'CHO_DUYET' && <button className="button quiet" disabled={withdrawal.busy} onClick={() => void withdrawal.run(async () => {
          try { await api('/dong-gop-di-san/' + row.dongGopId + '/rut', 'PUT') } finally { mine.reload() }
        }, 'Đã rút đóng góp. Bài không được công bố.')}>Rút bài</button>}</article>)}
      {mine.data?.tong === 0 && <Empty title="Chưa có bài đóng góp." />}
      {mine.data && <Pager list={mine.data} change={setPage} />}
    </aside></div>
  </>
}

function SubmittedDetails({ row }: { row: Contribution }) {
  const [open, setOpen] = useState(false)
  return <details onToggle={e => setOpen(e.currentTarget.open)}><summary>Xem bài đã gửi</summary>
    {open && <><p className="prose">{row.noiDung}</p>
      {row.urlNguon && /^https?:\/\//i.test(row.urlNguon) && <a className="text-link" href={row.urlNguon} target="_blank" rel="noreferrer">Nguồn đã gửi</a>}
      {row.anhPath && <ProtectedPhoto path={row.anhPath} alt={'Ảnh đã gửi: ' + row.tieuDe} />}</>}
  </details>
}

function Pager({ list, change }: { list: Page<Contribution>; change: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(list.tong / list.kichThuoc))
  if (pages === 1 && list.trang === 1) return null
  return <div className="pager"><button className="button outline" disabled={list.trang <= 1} onClick={() => change(list.trang - 1)}>Trước</button>
    <span>Trang {list.trang}</span><button className="button outline" disabled={list.trang >= pages} onClick={() => change(list.trang + 1)}>Sau</button></div>
}

export function ModerationPage() {
  const [params, setParams] = useSearchParams()
  const status = contributionStatuses.find(([key]) => key === params.get('trangThai'))?.[0] ?? 'CHO_DUYET'
  return <div className="workspace">
    <PageTitle eyebrow="KHÔNG GIAN KIỂM DUYỆT VĂN HÓA" title="Duyệt tư liệu cộng đồng" text="Đối chiếu bài gửi với hồ sơ gốc trước khi quyết định công bố." />
    <nav className="chips" aria-label="Lọc theo trạng thái">{contributionStatuses.map(([key, label]) =>
      <button type="button" className={status === key ? 'chip active' : 'chip'} aria-pressed={status === key} key={key} onClick={() => setParams({ trangThai: key })}>{label}</button>)}</nav>
    <ModerationQueue key={status} status={status} />
  </div>
}

function ModerationQueue({ status }: { status: string }) {
  const [page, setPage] = useState(1), [id, select] = useState<number>()
  const [decision, setDecision] = useState<Contribution>()
  const queue = useResource<Page<Contribution>>(moderationPath + qs({ trangThai: status, trang: page }))
  const selected = queue.data?.muc.find(x => x.dongGopId === id)
  function refresh() { select(undefined); queue.reload() }
  return <>
    {decision && <section className="surface" role="status"><Status value={decision.trangThai} /><h3>#{decision.dongGopId} · {decision.tieuDe}</h3>
      {decision.trangThai === 'DA_DUYET' ? <><p>{decision.loai === 'DI_SAN_MOI' ? 'Đã tạo hồ sơ di sản công khai.' : 'Đã thêm tư liệu vào hồ sơ gốc.'} {decision.anhPath && (decision.loai === 'DI_SAN_MOI' ? 'Ảnh gửi kèm là ảnh bìa.' : 'Ảnh gửi kèm đã được thêm vào thư viện.')}</p><PublicationLinks row={decision} /></>
        : <p>Không công bố bài hoặc ảnh. Lý do gửi cho thành viên: {decision.lyDo}</p>}</section>}
    <div className="detail-columns reverse"><section className="surface"><h2>Danh sách đóng góp{queue.data ? ` (${queue.data.tong})` : ''}</h2>
      <button className="button quiet" type="button" onClick={refresh}>Cập nhật danh sách</button><LoadState {...queue} retry={refresh} />
      {queue.data?.muc.map(row => <button type="button" className={'queue-row' + (id === row.dongGopId ? ' selected' : '')} key={row.dongGopId} onClick={() => { select(row.dongGopId); setDecision(undefined) }}>
        <span><strong>{row.tieuDe}</strong><small>#{row.dongGopId} · {typeLabel(row)} · {vnDate(row.taoLucUtc)}{row.anhPath && ' · Có ảnh'}</small></span><Status value={row.trangThai} />
      </button>)}{queue.data?.tong === 0 && <Empty title="Danh sách này đang trống." />}
      {queue.data && <Pager list={queue.data} change={n => { setPage(n); select(undefined) }} />}
    </section><section className="surface">{selected ? <ReviewPanel key={selected.dongGopId} row={selected} onDecision={row => { setDecision(row); refresh() }} refreshQueue={queue.reload} />
      : <Empty title="Chọn một đóng góp để xem chi tiết." />}</section></div>
  </>
}

function ReviewPanel({ row, onDecision, refreshQueue }: { row: Contribution; onDecision: (row: Contribution) => void; refreshQueue: () => void }) {
  const { profile } = useSession()
  const supplement = row.loai === 'BO_SUNG', pending = row.trangThai === 'CHO_DUYET'
  const original = useResource<HeritageDetail>(supplement && row.slugDiSan ? placePath(row.slugDiSan) : null)
  const place = original.data?.diSan
  const [reason, setReason] = useState(''), [slug, setSlug] = useState('')
  const [photoReady, setPhotoReady] = useState(false), [attempt, setAttempt] = useState(0)
  const own = profile?.nguoiDungId === row.nguoiDungId
  const action = useAction()
  const canPublish = (!supplement || (!!place && place.diSanId === row.diSanId)) && (!row.anhPath || photoReady)
  async function decide(approve: boolean) {
    await action.run(async () => {
      if (approve && !canPublish) throw Error('Cần đối chiếu hồ sơ và xem được ảnh gửi kèm trước khi công bố.')
      if (approve && !supplement && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim())) throw Error('Nhập slug gồm chữ thường không dấu, số và dấu gạch nối.')
      if (!approve && !reason.trim()) throw Error('Hãy ghi lý do để thành viên biết vì sao bài bị từ chối.')
      try {
        const saved = await api<Contribution>(`${moderationPath}/${row.dongGopId}/duyet`, 'PUT', {
          quyetDinh: approve ? 'DA_DUYET' : 'TU_CHOI', slug: approve && !supplement ? slug.trim() : null, lyDo: approve ? null : reason.trim(),
        })
        onDecision(saved)
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) refreshQueue()
        throw error
      }
    })
  }
  return <>
    <Status value={row.trangThai} /><p>{typeLabel(row)} #{row.dongGopId} · Thành viên #{row.nguoiDungId} · {vnDate(row.taoLucUtc)}</p>
    {supplement && <section className="record"><p className="eyebrow">HỒ SƠ DI SẢN GỐC · #{row.diSanId}</p>
      <LoadState {...original} retry={original.reload} />{place && <><h3>{place.ten}</h3><p>{place.loaiDiSan} · {place.tinhThanh}</p><p>{place.diaChi}</p>
        <div className="place-cover"><Cover slug={place.slug} path={place.anhBiaPath} alt={'Ảnh bìa hiện tại của ' + place.ten} /></div>
        <p>{place.tomTat}</p><Link className="text-link" to={placePath(place.slug)} target="_blank" rel="noreferrer">Đọc toàn bộ hồ sơ gốc (tab mới)</Link></>}
      {!row.slugDiSan && <p>Di sản gốc không còn công khai. Không thể công bố bổ sung.</p>}
    </section>}
    <p className="eyebrow">NỘI DUNG THÀNH VIÊN GỬI</p><h2>{row.tieuDe}</h2><p className="prose">{row.noiDung}</p>
    {row.diaChi && <p>{row.diaChi} · {row.viDo}, {row.kinhDo}</p>}
    {row.urlNguon && /^https?:\/\//i.test(row.urlNguon) && <p><a href={row.urlNguon} target="_blank" rel="noreferrer" className="text-link">Nguồn: {row.urlNguon}</a></p>}
    {row.anhPath && (pending || row.trangThai === 'DA_DUYET') && <div><strong>Ảnh thành viên gửi</strong>
      <ProtectedPhoto key={attempt} path={row.anhPath} alt={'Ảnh đề xuất: ' + row.tieuDe} onReady={() => setPhotoReady(true)} />
      {!photoReady && <button type="button" className="button quiet" onClick={() => setAttempt(n => n + 1)}>Tải lại ảnh</button>}</div>}
    {row.lyDo && <p>Lý do từ chối: {row.lyDo}</p>}{row.duyetLucUtc && <p>Ngày xử lý: {vnDate(row.duyetLucUtc)}</p>}
    <PublicationLinks row={row} />
    {pending && (own ? <p>Bạn là người gửi. Một cán bộ khác phải xử lý đóng góp này.</p> : <div className="form-stack block">
      <strong>Nếu duyệt</strong><p>{supplement ? 'Nội dung và nguồn được thêm vào mục Tư liệu. Ảnh gửi kèm được thêm vào thư viện, không thay ảnh bìa hay bài viết gốc.' : 'Hệ thống tạo một hồ sơ di sản công khai mới. Ảnh gửi kèm sẽ là ảnh bìa.'}</p>
      {!supplement && <label>Slug cho trang mới (bắt buộc khi duyệt)<input value={slug} onChange={e => setSlug(e.target.value)} maxLength={160} placeholder="vi-du-di-san-moi" /></label>}
      <button type="button" className="button primary" disabled={action.busy || !canPublish} onClick={() => void decide(true)}>Duyệt và công bố</button>
      <label>Lý do từ chối (gửi cho thành viên)<textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={3} /></label>
      <button type="button" className="button outline" disabled={action.busy} onClick={() => void decide(false)}>Từ chối, không công bố</button>
      <Feedback error={action.error} />
    </div>)}
  </>
}
