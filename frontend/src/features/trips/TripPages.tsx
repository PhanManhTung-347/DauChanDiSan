import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { qs } from '../../shared/api'
import { Empty, LoadState } from '../../shared/ui'
import { useResource } from '../../shared/hooks'
import { TripListView } from './TripListView'
import { TripEditor } from './TripEditor'
import { TripActiveView } from './TripActiveView'
import { TripSummaryView } from './TripSummaryView'
import { useDetails } from './useDetails'
import { matchesOptionForKey, parseDayParam, parseThemParam, type StopOption, type TripDetail } from './tripModel'
import './chat-trip.css'
import './planner.css'
import './journey.css'

function TripWorkspace({ search, savedDay, onSaved, onOpenEdit, onExitEdit, onReload, reset }: {
  search: URLSearchParams; savedDay?: number
  onSaved: (id: number, day: number, keepMode?: boolean) => void
  onOpenEdit: (id: number) => void
  onExitEdit: (id: number) => void
  onReload: () => void
  reset: () => void
}) {
  const id = search.get('hanhTrinhId')
  const validId = id != null && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))
  const detail = useResource<TripDetail>(validId ? '/hanh-trinh/' + id : null)
  const raw = search.get('them') ?? (search.has('diSanId') ? 'DI_SAN:' + search.get('diSanId')
    : search.has('traiNghiemId') ? 'TRAI_NGHIEM:' + search.get('traiNghiemId')
      : search.has('dichVuId') ? 'DICH_VU:' + search.get('dichVuId') : null)
  const request = parseThemParam(raw)
  const day = parseDayParam(search.get('ngay'), savedDay ?? 1)
  const lookup = useDetails<{ muc: StopOption[] }>(request.items.map(key =>
    '/hanh-trinh/danh-muc-diem' + qs({ loai: key.loai, id: key.id })))
  if ((id != null && !validId) || (raw != null && (!request.items.length || (search.has('ngay') && !parseDayParam(search.get('ngay'), 0))))) {
    return <Empty title="Liên kết hành trình hoặc điểm đến không hợp lệ."><Link className="text-link" to="/hanh-trinh">Hành trình của tôi</Link></Empty>
  }
  if (detail.loading || detail.error || lookup.loading) return <>
    <LoadState {...detail} retry={detail.reload} /><LoadState {...lookup} retry={lookup.reload} />
    <Link className="text-link" to="/hanh-trinh">Hành trình của tôi</Link>
  </>
  // Only use exact, authorized catalog matches. Never trust names, prices or coordinates in links.
  const pool = (lookup.rows ?? []).flatMap(page => page.muc ?? [])
  const direct = request.items.flatMap(item => {
    const found = pool.find(row => matchesOptionForKey(row, item))
    return found ? [found] : []
  })
  const skipped = request.invalidCount + request.items.length - direct.length
  const trip = detail.data?.hanhTrinh
  const forceEdit = search.get('cheDo') === 'sua' || direct.length > 0

  if (detail.data && trip) {
    if (trip.trangThai === 'DANG_DI' && !forceEdit) {
      return <TripActiveView
        detail={detail.data}
        onEditPlan={() => onOpenEdit(trip.hanhTrinhId)}
        onChanged={detail.reload}
      />
    }
    if (trip.trangThai === 'HOAN_THANH' || trip.trangThai === 'DA_HUY') {
      return <TripSummaryView
        detail={detail.data}
        onDuplicated={newId => onSaved(newId, 1, false)}
        onChanged={onReload}
      />
    }
  }

  return <TripEditor
    detail={detail.data}
    direct={direct}
    initialDay={day}
    saved={!!savedDay}
    returningToLive={!!(trip && trip.trangThai === 'DANG_DI' && forceEdit)}
    warning={[lookup.error ?? '', skipped ? `${skipped} điểm không hợp lệ hoặc không còn trong danh mục.` : '',
      request.truncated ? 'Chỉ nhận 30 điểm đầu tiên mỗi lần.' : ''].filter(Boolean).join(' ')}
    onSaved={(savedId, savedActiveDay) => onSaved(savedId, savedActiveDay, false)}
    onBackToLive={trip ? () => onExitEdit(trip.hanhTrinhId) : undefined}
    reset={reset}
  />
}

export function TripsPage() {
  const [search, setSearch] = useSearchParams()
  const location = useLocation()
  const [saved, setSaved] = useState<{ id: number; day: number }>()
  const [revision, setRevision] = useState(0)
  const editing = ['hanhTrinhId', 'them', 'diSanId', 'dichVuId', 'traiNghiemId', 'moi'].some(key => search.has(key))
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [location.key])
  if (!editing) return <TripListView
    onCreateNew={() => { setSaved(undefined); setSearch({ moi: '1' }) }}
    onOpenTrip={(id, mode) => {
      setSaved(undefined)
      setSearch(mode === 'edit' ? { hanhTrinhId: String(id), cheDo: 'sua' } : { hanhTrinhId: String(id) })
    }}
  />
  return <TripWorkspace key={location.key + '-' + revision} search={search}
    savedDay={saved && search.size === 1 && String(saved.id) === search.get('hanhTrinhId') ? saved.day : undefined}
    onSaved={(id, day) => {
      setSaved({ id, day })
      setRevision(v => v + 1)
      setSearch({ hanhTrinhId: String(id) }, { replace: true })
    }}
    onOpenEdit={id => {
      setSaved(undefined)
      setSearch({ hanhTrinhId: String(id), cheDo: 'sua' })
    }}
    onExitEdit={id => {
      setSaved(undefined)
      setRevision(v => v + 1)
      setSearch({ hanhTrinhId: String(id) }, { replace: true })
    }}
    onReload={() => {
      setSaved(undefined)
      setRevision(v => v + 1)
      const currentId = search.get('hanhTrinhId')
      if (currentId) setSearch({ hanhTrinhId: currentId }, { replace: true })
    }}
    reset={() => {
      setSaved(undefined)
      setRevision(v => v + 1)
      const currentId = search.get('hanhTrinhId')
      if (currentId) setSearch({ hanhTrinhId: currentId }, { replace: true })
    }} />
}
