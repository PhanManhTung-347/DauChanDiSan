import { lazy, Suspense, useMemo, useState } from 'react'
import { Camera, MapPinned } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../../shared/api'
import { useAction, useResource } from '../../shared/hooks'
import type { Heritage, Page } from '../../shared/types'
import { Feedback, LoadState, ProtectedPhoto } from '../../shared/ui'
import { vnDate } from '../../shared/format'
import type { TripMapPoint } from './TripMap'
import type { Journal, TripCheckIn } from './tripModel'
import { useDetails } from './useDetails'

const TripMap = lazy(() => import('./TripMap'))

export function TripMapSection({ points, tripId, checkInIds, day, date, highlightedKey, selectPoint }: {
  points: TripMapPoint[]; tripId?: number; checkInIds?: number[]; day: number; date: string
  highlightedKey?: string; selectPoint: (key: string) => void
}) {
  const [selectedCheckIn, setSelectedCheckIn] = useState<number>()
  const [showAttach, setShowAttach] = useState(false)
  const [historyPage, setHistoryPage] = useState(1)
  // Attaching a check-in shouldn't fetch a new version of the draft or unmount it on failure.
  const [attached, setAttached] = useState<number[]>([])
  const allIds = [...(checkInIds ?? []), ...attached]
  const details = useDetails<TripCheckIn>(allIds.map(id => '/check-in/' + id))
  const needsCatalog = details.rows?.some(row => row.viDo == null || row.kinhDo == null)
  const catalog = useResource<Page<Heritage>>(needsCatalog ? '/di-san?kichThuoc=100' : null)
  const history = useResource<Page<TripCheckIn>>(showAttach && tripId ? '/check-in?trang=' + historyPage : null)
  const journalList = useResource<Journal[]>(selectedCheckIn && tripId ? '/so-tay/hanh-trinh/' + tripId : null)
  const journals = useDetails<{ journal: Journal }>((journalList.data ?? [])
    .filter(item => item.checkInId === undefined || item.checkInId === selectedCheckIn)
    .map(item => '/so-tay/' + item.nhatKyId))
  const attach = useAction()
  const checkIns = useMemo(() => (details.rows ?? []).map(row => {
    if (row.viDo != null && row.kinhDo != null) return row
    const place = catalog.data?.muc.find(place => place.diSanId === row.diSanId)
    return place ? { ...row, viDo: place.viDo, kinhDo: place.kinhDo, toaDoThamChieu: true } : row
  }), [details.rows, catalog.data])
  const opened = checkIns.find(row => row.checkInId === selectedCheckIn)
  const linkedJournals = (journals.rows ?? []).map(row => row.journal)
    .filter(row => row.checkInId === selectedCheckIn)
  const available = history.data?.muc.filter(row => !allIds.includes(row.checkInId)) ?? []

  return <aside className="tp-panel tp-map-card">
    <div className="tp-map-head">
      <h2><MapPinned size={18} /> Bản đồ hành trình</h2>
      <small>{points.filter(p => p.viDo != null && p.kinhDo != null).length} điểm có tọa độ</small>
    </div>
    <Suspense fallback={<LoadState loading />}>
      <TripMap points={points} checkIns={checkIns} onOpenCheckIn={setSelectedCheckIn}
        syncedDay={date} syncedDayLabel={'Ngày ' + day} highlightedKey={highlightedKey} onSelectPoint={selectPoint} />
    </Suspense>
    {tripId && <section className="tp-checkins form-stack">
      <div className="tp-row"><strong><Camera size={16} /> Check-in ({allIds.length})</strong>
        <Link className="tp-link" to="/check-in">Check-in mới</Link></div>
      <LoadState {...details} retry={details.reload} />
      {checkIns.length > 0 && <div className="inline" aria-label="Danh sách check-in đã gắn">
        {checkIns.map(row => <button type="button" className="tp-pill-btn" key={row.checkInId}
          aria-pressed={selectedCheckIn === row.checkInId} onClick={() => setSelectedCheckIn(row.checkInId)}>
          {row.tenDiSan} · {vnDate(row.ngayDiaPhuong ?? row.thoiGianUtc)}
        </button>)}
      </div>}
      {opened && <article className="record" aria-label="Chi tiết check-in">
        <div className="tp-row"><strong>{opened.tenDiSan}</strong>
          <button type="button" className="tp-ghost-btn" onClick={() => setSelectedCheckIn(undefined)}>Đóng</button>
        </div>
        <small>{vnDate(opened.ngayDiaPhuong ?? opened.thoiGianUtc)}
          {opened.toaDoThamChieu ? ' · Vị trí tham chiếu tại di sản' : ''}</small>
        {opened.ghiChu && <p className="prose">{opened.ghiChu}</p>}
        {opened.anhPath && !opened.anhPath.startsWith('demo/') &&
          <ProtectedPhoto path={opened.anhPath} alt={opened.tenDiSan} />}
        <LoadState {...journalList} retry={journalList.reload} />
        <LoadState {...journals} retry={journals.reload} />
        {linkedJournals.map(note => <section className="record" key={note.nhatKyId}>
          <small>Sổ tay · {vnDate(note.ngayGhi)}</small><h4>{note.tieuDe}</h4>
          {note.noiDung && <p className="prose">{note.noiDung}</p>}
          {note.anhBiaPath && !note.anhBiaPath.startsWith('demo/') &&
            <ProtectedPhoto path={note.anhBiaPath} alt={note.tieuDe} />}
        </section>)}
      </article>}
      <details onToggle={event => setShowAttach(event.currentTarget.open)}>
        <summary>Gắn check-in đã lưu vào hành trình</summary>
        <LoadState {...history} retry={history.reload} />
        {showAttach && history.data && <div className="form-stack">
          {available.length === 0 && <small className="muted">Trang này chưa có check-in khác để gắn.</small>}
          {available.map(row => <div className="tp-row" key={row.checkInId}>
            <span>{row.tenDiSan} · {vnDate(row.ngayDiaPhuong ?? row.thoiGianUtc)}</span>
            <button type="button" className="button outline" disabled={attach.busy}
              onClick={() => void attach.run(async () => {
                await api('/check-in/' + row.checkInId + '/hanh-trinh/' + tripId, 'PUT')
                setAttached(ids => [...ids, row.checkInId])
              }, 'Đã gắn check-in vào hành trình.')}>Gắn</button>
          </div>)}
          {history.data.tong > history.data.kichThuoc && <div className="inline">
            <button type="button" className="button quiet" disabled={historyPage <= 1}
              onClick={() => setHistoryPage(page => page - 1)}>Trang trước</button>
            <button type="button" className="button quiet" disabled={historyPage * history.data.kichThuoc >= history.data.tong}
              onClick={() => setHistoryPage(page => page + 1)}>Trang sau</button>
          </div>}
        </div>}
        <Feedback error={attach.error} message={attach.message} />
      </details>
    </section>}
  </aside>
}
