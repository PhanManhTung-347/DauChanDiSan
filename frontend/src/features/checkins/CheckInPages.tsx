import { useRef, useState } from 'react'
import { ArrowUpRight, BookOpen, BookOpenText, CalendarDays, Check, ChevronDown, ChevronRight, Copy, Feather, Globe2, Images, Link2, LockKeyhole, MapPin, PenLine, Plus, Route, Share2, Stamp, Trash2, X } from 'lucide-react'
import { JourneyPhotos, EmptyJournalArt, JournalLandscape } from './JournalPaper'
import { CommunityLinks } from '../missions/CommunityLinks'
import './journal.css'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, qs, upload } from '../../shared/api'
import type { Gallery, Page, Trip } from '../../shared/types'
import { Cover, Feedback, LoadState, MediaGallery, PageTitle, ProtectedPhoto } from '../../shared/ui'
import { useAction, useResource } from '../../shared/hooks'
import { today, vnDate } from '../../shared/format'
import { Pager } from '../../shared/Pager'
import { hasPrivatePhoto } from './checkin-types'
import type { CheckInItem } from './checkin-types'
import { positiveId, tripUrl } from './trip-context'
import type { TripContext, TripStop } from './trip-context'
export { CheckInFormPage as CheckInPage } from './CheckInFormPage'

type Journal = {
  nhatKyId: number; tieuDe: string; noiDung?: string; ngayGhi: string; maChiaSe?: string; congKhai: boolean
  anhBiaPath?: string; anhPaths?: string[]; videoPath?: string; diemHanhTrinhId?: number | null; checkInId?: number | null
}

function CheckInSelect({ tripId, stop, initial }: { tripId: number; stop?: TripStop; initial?: CheckInItem }) {
  const [page, setPage] = useState(1)
  const [chosen, setChosen] = useState(initial)
  const checkins = useResource<Page<CheckInItem>>('/check-in' + qs({ trang: page, diSanId: stop?.diSanId }))
  const rows = (checkins.data?.muc ?? []).filter(c => (!stop?.diSanId || stop.diSanId === c.diSanId)
    && (!c.hanhTrinhId || c.hanhTrinhId === tripId))
  if (chosen && !rows.some(c => c.checkInId === chosen.checkInId)) rows.unshift(chosen)
  return <div className="jr-stamps">
    <label><span><Stamp size={15} /> Gắn check-in</span><select name="checkIn" value={chosen?.checkInId ?? ''}
      onChange={e => setChosen(rows.find(c => c.checkInId === Number(e.target.value)))}>
      <option value="">{checkins.data?.tong === 0 ? 'Chưa có check-in' : 'Không gắn check-in'}</option>
      {rows.map(c => <option key={c.checkInId} value={c.checkInId}>{c.tenDiSan} · {vnDate(c.ngayDiaPhuong ?? c.thoiGianUtc)}</option>)}
    </select></label>
    {chosen && <Link className="text-link" to={`/check-in?checkInId=${chosen.checkInId}`}>Xem check-in đã chọn</Link>}
    <LoadState {...checkins} retry={checkins.reload} />
    {checkins.data && <Pager page={page} total={checkins.data.tong} size={checkins.data.kichThuoc} change={setPage} label="Trang danh sách check-in để gắn" />}
  </div>
}

export function JournalsPage() {
  const editor = useRef<HTMLElement>(null)
  const dirty = useRef(false)
  const uploaded = useRef(new WeakMap<File, string>())
  const [attachments, setAttachments] = useState<{ key: string; files: File[] }>()
  const [uploadStatus, setUploadStatus] = useState('')
  const [length, setLength] = useState<number>()
  const [filter, setFilter] = useState('')
  const [tripPage,setTripPage]=useState(1)
  const [formVersion, setFormVersion] = useState(0)
  const [passportVersion, setPassportVersion] = useState(0)
  const trips = useResource<Page<Trip>>('/hanh-trinh?trang='+tripPage)
  const [search,setSearch] = useSearchParams()
  const requestedTrip = search.get('hanhTrinhId')
  const requestedStop = search.get('diemHanhTrinhId')
  const requestedCheckIn = search.get('checkInId')
  const trip = requestedTrip ?? (trips.data?.muc[0] ? String(trips.data.muc[0].hanhTrinhId) : '')
  const tripId = positiveId(trip)
  const context = useResource<TripContext & { hanhTrinh: Trip }>(tripId ? `/hanh-trinh/${tripId}` : null)
  const journals = useResource<Journal[]>(tripId ? '/so-tay/hanh-trinh/' + tripId : null)
  const entryId=search.get('nhatKyId')
  const selected=journals.data?.find(j=>String(j.nhatKyId)===entryId)
  function switchPage(params: Record<string, string>, focusEditor = false) {
    if (dirty.current && !confirm('Bạn có thay đổi chưa lưu. Bỏ thay đổi để chuyển trang ghi chép?')) return
    dirty.current = false
    setAttachments(undefined)
    setLength(undefined)
    setFilter('')
    setSearch(params, { replace: true })
    if (focusEditor) editor.current?.scrollIntoView({ block: 'start' })
  }
  function setSelected(row?: Journal) {
    switchPage(row ? { hanhTrinhId: trip, nhatKyId: String(row.nhatKyId) } : { hanhTrinhId: trip }, !!row)
  }
  const info = useResource<{ journal: Journal; media:(Gallery & {thuTu:number})[] }>(selected ? '/so-tay/' + selected.nhatKyId : null)
  const action = useAction()
  const pointId = selected ? selected.diemHanhTrinhId : positiveId(requestedStop)
  const stop = context.data?.diem.find(p => p.diemHanhTrinhId === pointId)
  const checkInId = !entryId && (requestedCheckIn === null ? stop?.checkInId : positiveId(requestedCheckIn))
  const stamp = useResource<CheckInItem>(checkInId ? `/check-in/${checkInId}` : null)
  const invalidStop = !entryId && requestedStop !== null && (!requestedTrip || !positiveId(requestedStop) || (context.data && !stop))
  const invalidStamp = !entryId && ((requestedCheckIn !== null && !checkInId)
    || (stamp.data && ((stop?.diSanId && stamp.data.diSanId !== stop.diSanId)
      || (stamp.data.hanhTrinhId && stamp.data.hanhTrinhId !== tripId))))
  const ready = !invalidStop && !invalidStamp && (requestedStop === null || !!stop) && (!checkInId || !!stamp.data)
  const linkedStop = (id?: number | null) => context.data?.diem.find(p => p.diemHanhTrinhId === id)
  const formKey = `${trip}/${selected?.nhatKyId ?? 'new'}/${pointId}/${checkInId}/${formVersion}`
  const photos = attachments?.key === formKey ? attachments.files : []
  const current = context.data?.hanhTrinh ?? trips.data?.muc.find(t => t.hanhTrinhId === tripId)
  const stops = context.data?.diem ?? []
  const entries = journals.data ?? []
  const matches = entries.filter(j => j.tieuDe.toLocaleLowerCase('vi').includes(filter.trim().toLocaleLowerCase('vi')))
  const isPublic = !!selected?.congKhai
  return <div className="jr-page">
    <header className="jr-cover">
      <JournalLandscape path={current?.anhBiaPath} stops={stops} />
      <div className="jr-kicker"><BookOpen size={18} /> Kỷ niệm chuyến đi</div>
      <h1>Sổ tay <em>hành trình</em></h1>
      <p>Lưu từng khoảnh khắc, kể lại câu chuyện của bạn.</p>
      {((trips.data?.muc.length ?? 0) > 0 || !!requestedTrip) && <div className="jr-switcher">
        <label><Route size={17} /><select aria-label="Chọn hành trình" value={trip} disabled={action.busy} onChange={e => switchPage({ hanhTrinhId: e.target.value })}>
          {!trip && <option value="" disabled>Chọn hành trình</option>}
          {requestedTrip && !trips.data?.muc.some(x => String(x.hanhTrinhId) === requestedTrip) && <option value={requestedTrip}>{current?.tieuDe ?? 'Hành trình đã chọn'}</option>}
          {trips.data?.muc.map(x => <option value={x.hanhTrinhId} key={x.hanhTrinhId}>{x.tieuDe}</option>)}
        </select><ChevronDown size={16} /></label>
        <Link to={tripUrl(tripId)}>Về hành trình <ArrowUpRight size={16} /></Link>
      </div>}
      {trips.data?.tong === 0 && <Link className="button primary" to="/hanh-trinh?moi=1"><Plus size={17} /> Tạo hành trình đầu tiên</Link>}
      {current && <div className="jr-dates"><CalendarDays size={15} />{vnDate(current.ngayBatDau)}{current.ngayKetThuc !== current.ngayBatDau && ` – ${vnDate(current.ngayKetThuc)}`}</div>}
    </header>
    <CommunityLinks key={formVersion + passportVersion} page="journal" diSanId={stamp.data?.diSanId ?? stop?.diSanId} />
    <LoadState {...trips} retry={trips.reload} />
    {requestedTrip !== null && !tripId && <Feedback error="Mã hành trình không hợp lệ. Hãy chọn lại hành trình." />}
    {trips.data && <Pager page={tripPage} total={trips.data.tong} size={trips.data.kichThuoc} change={page=>{if(trip && !requestedTrip)setSearch({hanhTrinhId:trip},{replace:true});setTripPage(page)}} label="Trang hành trình"/>}
    {tripId && <div className="jr-spread">
      <section className="jr-sheet jr-editor" ref={editor}>
        <div className="jr-heading">
          <h2><Feather />{selected ? 'Sửa ghi chép' : 'Viết ghi chép mới'}</h2>
          <span className={isPublic ? 'jr-access shared' : 'jr-access'}>{isPublic ? <Globe2 size={14} /> : <LockKeyhole size={14} />}{isPublic ? 'Công khai' : 'Riêng tư'}</span>
        </div>
      {entryId && journals.data && !selected && <p role="alert">Không tìm thấy ghi chép này trong hành trình. <button type="button" onClick={()=>setSelected(undefined)}>Về sổ tay</button></p>}
      <LoadState {...context} retry={context.reload} />
      <LoadState {...stamp} retry={stamp.reload} />
      {invalidStop && <Feedback error="Điểm dừng không thuộc hành trình này hoặc đã bị xóa." />}
      {invalidStamp && <Feedback error="Check-in không phù hợp với hành trình hoặc điểm dừng đã chọn." />}
      {(invalidStop || invalidStamp || stamp.error || (context.error && requestedStop !== null)) && <button type="button" className="button quiet" onClick={() => setSelected()}>Bỏ liên kết, ghi cho cả hành trình</button>}
      {stop && <div className="jr-linked"><MapPin size={16} /><strong>{stop.ten}</strong> · {vnDate(stop.ngayDuKien)}
        {!selected && <button type="button" className="jr-icon" aria-label="Bỏ chọn điểm dừng" title="Bỏ chọn điểm dừng" disabled={action.busy} onClick={() => setSelected()}><X size={16} /></button>}
      </div>}
      {selected?.checkInId && <Link className="text-link" to={`/check-in?checkInId=${selected.checkInId}`}>Xem check-in đã gắn</Link>}
      {tripId && journals.data && ((!entryId && ready) || info.data) && <form key={formKey} className="jr-form" onChange={() => { dirty.current = true }} onSubmit={e => {
        e.preventDefault(); const form = e.currentTarget; const f = new FormData(form)
        void action.run(async () => {
          const anhMoiPaths: string[] = []
          try {
            for (const file of photos) {
              setUploadStatus(`Đang tải ảnh ${anhMoiPaths.length + 1}/${photos.length}…`)
              const path = uploaded.current.get(file) ?? await upload(file)
              uploaded.current.set(file, path)
              anhMoiPaths.push(path)
            }
          } finally { setUploadStatus('') }
          const fields = {
            tieuDe: f.get('title'), noiDung: f.get('text'), ngayGhi: f.get('date'), anhMoiPaths,
            anhBiaPath: info.data?.journal.anhBiaPath ?? null, videoPath: info.data?.journal.videoPath ?? null,
          }
          await api(selected ? '/so-tay/' + selected.nhatKyId : '/so-tay/hanh-trinh/' + trip, selected ? 'PUT' : 'POST',
            selected ? fields : { ...fields, diemHanhTrinhId: stop?.diemHanhTrinhId ?? null, checkInId: Number(f.get('checkIn')) || null })
          dirty.current = false
          form.reset(); setFormVersion(v => v + 1); setSelected(); journals.reload()
        }, 'Đã lưu ghi chép vào hành trình.')
      }}>
        <fieldset disabled={action.busy}>
          <input className="jr-title" name="title" aria-label="Tiêu đề" placeholder="Đặt tên cho kỷ niệm này…" defaultValue={info.data?.journal.tieuDe ?? (stop?.ten ?? stamp.data?.tenDiSan)?.slice(0, 160)} required maxLength={160} />
          <div className="jr-fields">
            <label><span><CalendarDays size={15} /> Ngày ghi</span><input name="date" type="date" required defaultValue={info.data?.journal.ngayGhi ?? stamp.data?.ngayDiaPhuong ?? stop?.ngayDuKien ?? today()} /></label>
            {!selected && <CheckInSelect tripId={tripId} stop={stop} initial={stamp.data} />}
          </div>
          <textarea name="text" aria-label="Nội dung" placeholder="Điều gì khiến bạn nhớ nhất về chuyến đi hôm nay?" maxLength={16000} rows={5} defaultValue={info.data?.journal.noiDung} onChange={e => setLength(e.target.value.length)} required />
          <small className="jr-length">{(length ?? info.data?.journal.noiDung?.length ?? 0).toLocaleString('vi-VN')} / 16.000 ký tự</small>
          <div className="jr-save">
            <JourneyPhotos files={photos} onChange={files => setAttachments({ key: formKey, files })} />
            <button className="button primary"><Check size={17} /> {uploadStatus || 'Lưu ghi chép'}</button>
          </div>
          {selected && <button type="button" className="button outline" onClick={() => setSelected()}><Plus size={16} /> Tạo ghi chép mới</button>}
        </fieldset>
      </form>}
      <LoadState {...info} retry={info.reload} /><Feedback error={action.error} message={action.message} />
      {selected && info.data && <section className="jr-album"><h3><Images size={21} /> Album ghi chép</h3>
        <div className="photo-grid">
          {hasPrivatePhoto(info.data.journal.anhBiaPath) && <figure>
            <ProtectedPhoto path={info.data.journal.anhBiaPath} alt={selected.tieuDe} />
          </figure>}
          {info.data.media.map(m => hasPrivatePhoto(m.anhPath) && <figure key={m.mediaId}>
            <ProtectedPhoto path={m.anhPath} alt={m.chuThich ?? selected.tieuDe} />
            {m.chuThich && <figcaption>{m.chuThich}</figcaption>}
          </figure>)}
        </div>
        <MediaGallery title={selected.tieuDe} items={info.data.media.filter(m => m.videoPath)}/>
        {info.data.media.map(m=><p key={m.mediaId}>{m.chuThich || 'Tệp '+m.thuTu} <button disabled={action.busy} onClick={()=>{if(confirm('Gỡ tệp khỏi album?'))void action.run(async()=>{
          await api('/so-tay/'+selected.nhatKyId+'/media/'+m.mediaId,'DELETE');info.reload();journals.reload()
        })}}>Gỡ</button></p>)}
        <form className="form-stack" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form),file=f.get('file')
          if(!(file instanceof File)||!file.size)return
          void action.run(async()=>{const path=await upload(file);await api('/so-tay/'+selected.nhatKyId+'/media','POST',{
            anhPath:path.endsWith('.mp4')?null:path,videoPath:path.endsWith('.mp4')?path:null,chuThich:f.get('caption'),
            thuTu:Math.max(0,...(info.data?.media??[]).map(m=>m.thuTu))+1
          });form.reset();info.reload();journals.reload()})
        }}><label>Ảnh hoặc video<input type="file" name="file" required accept="image/jpeg,image/png,image/webp,video/mp4"/></label>
          <label>Chú thích<input name="caption" maxLength={250}/></label><button className="button outline" disabled={action.busy}><Plus size={16} /> Thêm vào album</button></form></section>}
      </section>
      <aside className="jr-library">
        <section className="jr-sheet">
          <div className="jr-heading"><h2><BookOpenText />Ghi chép của tôi</h2>{journals.data && <span className="jr-count">{entries.length}</span>}</div>
          <LoadState {...journals} retry={journals.reload} />
          {journals.data && !entries.length && <div className="jr-empty">
            <EmptyJournalArt />
            <h3>Trang đầu tiên còn trống</h3>
            <p>Ghi chép bạn lưu cho chuyến đi này sẽ xuất hiện ở đây.</p>
          </div>}
          {(entries.length > 3 || filter) && <input className="jr-search" type="search" value={filter} onChange={e => setFilter(e.target.value)} placeholder="Tìm theo tiêu đề…" aria-label="Tìm ghi chép" />}
          {filter && !matches.length && <p>Không tìm thấy ghi chép phù hợp.</p>}
          {matches.map(j => <article className="jr-record" key={j.nhatKyId} aria-current={selected?.nhatKyId === j.nhatKyId}>
            {(hasPrivatePhoto(j.anhBiaPath) || !!j.anhPaths?.length) && <div className="jr-thumb">
              <ProtectedPhoto path={hasPrivatePhoto(j.anhBiaPath) ? j.anhBiaPath : j.anhPaths![0]} alt={j.tieuDe} />
              {!!j.anhPaths?.length && <span><Images size={15} /> {j.anhPaths.length} ảnh</span>}
            </div>}
            <small>{vnDate(j.ngayGhi)} · {j.congKhai ? 'Công khai' : 'Riêng tư'}</small>
            <h3>{j.tieuDe}</h3>
            {j.diemHanhTrinhId && <p><MapPin size={14} /> {linkedStop(j.diemHanhTrinhId)?.ten ?? `#${j.diemHanhTrinhId}`}</p>}
            <div className="jr-tools">
              <button disabled={action.busy || j === selected} onClick={() => setSelected(j)}><PenLine size={15} />{j === selected ? 'Đang sửa' : 'Sửa'}</button>
              <button disabled={action.busy} onClick={() => {
                if (!j.congKhai && !confirm('Công khai ghi chép và album này cho người có liên kết?')) return
                void action.run(async () => {
                  await api(`/so-tay/${j.nhatKyId}/chia-se`, 'PUT', { congKhai: !j.congKhai })
                  journals.reload()
                }, j.congKhai ? 'Đã chuyển sang riêng tư.' : 'Đã công khai ghi chép.')
              }}><Share2 size={15} /> {j.congKhai ? 'Chuyển riêng tư' : 'Công khai'}</button>
              <button disabled={action.busy} onClick={() => {
                if (confirm('Xóa ghi chép này?')) void action.run(async () => {
                  await api('/so-tay/' + j.nhatKyId, 'DELETE')
                  if (selected?.nhatKyId === j.nhatKyId) { dirty.current = false; setSelected() }
                  journals.reload()
                  setPassportVersion(v => v + 1)
                }, 'Đã xóa ghi chép.')
              }}><Trash2 size={15} /> Xóa</button>
              {j.checkInId && <Link to={`/check-in?checkInId=${j.checkInId}`}><Stamp size={15} /> Xem check-in đã gắn</Link>}
              {j.congKhai && j.maChiaSe && <>
                <button disabled={action.busy} onClick={() => void action.run(() => navigator.clipboard.writeText(location.origin + '/so-tay/chia-se/' + j.maChiaSe), 'Đã sao chép liên kết.')}><Copy size={15} /> Sao chép liên kết</button>
                <Link to={'/so-tay/chia-se/' + j.maChiaSe}><Link2 size={15} /> Mở trang chia sẻ</Link>
              </>}
            </div>
          </article>)}
        </section>
        {!!stops.length && <section className="jr-sheet jr-places">
          <div className="jr-heading"><h2><MapPin />Viết theo điểm dừng</h2></div>
          <div className="jr-places-list">{stops.map(s => <button key={s.diemHanhTrinhId} disabled={action.busy || (!selected && stop === s)}
            onClick={() => switchPage({ hanhTrinhId: trip, diemHanhTrinhId: String(s.diemHanhTrinhId) }, true)}>
            <span className="jr-place-img"><Cover slug={s.slug ?? ''} path={s.anhBiaPath ?? undefined} alt="" /></span>
            <span>{s.ten}<small>{vnDate(s.ngayDuKien)}</small></span>
            {!selected && stop === s ? <Check size={18} /> : <ChevronRight size={18} />}
          </button>)}</div>
        </section>}
      </aside>
    </div>}
  </div>
}

export function SharedJournalPage() {
  const { code } = useParams()
  const entry = useResource<{ journal: Journal; media: Gallery[] }>('/so-tay/chia-se/' + code)
  const journal = entry.data?.journal
  return <><PageTitle eyebrow="TRANG SỔ TAY ĐƯỢC CHIA SẺ" title={journal?.tieuDe ?? 'Ghi chép di sản'} />
    <LoadState {...entry} retry={entry.reload} />{journal && <article className="surface prose"><p>{vnDate(journal.ngayGhi)}</p>
      <p>{journal.noiDung}</p>
      <MediaGallery title={journal.tieuDe} items={[{ anhPath: journal.anhBiaPath }, { videoPath: journal.videoPath }, ...(entry.data?.media ?? [])]} />
    </article>}
    {journal && <div className="inline block">
      <Link className="text-link" to="/so-tay"><Feather size={16} /> Viết nhật ký của bạn</Link>
      <Link className="text-link" to="/ho-chieu"><Stamp size={16} /> Mở hộ chiếu di sản</Link>
    </div>}
  </>
}
