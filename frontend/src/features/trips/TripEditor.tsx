import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown, ArrowLeft, ArrowUp, BedDouble, BookOpen, Camera,
  Compass, ExternalLink, GripVertical, Heart, Landmark, ListOrdered,
  Map as MapIcon, Navigation, Pencil, Play, Plus, Save, Sparkles, Trash2, Utensils, Wallet,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, ApiError } from '../../shared/api'
import { money, today, vnDate } from '../../shared/format'
import { useAction } from '../../shared/hooks'
import { Cover, Feedback } from '../../shared/ui'
import { addDays } from './proposal'
import { StopPickerDialog, type PickerTab } from './StopPickerDialog'
import { TripMapSection } from './TripMapSection'
import { changeTripStatus } from './tripActions'
import { TripConfirmDialog } from './TripConfirmDialog'
import {
  buildSavePoints, calcBudget, dateDistance, draftSnapshot, formatBudget, formatShortDate, moveStopByOffset, moveStopToDay,
  newStop, optionIdentity, reorderDayStops, savedStop, stopsForDay, STOP_KIND_LABELS, STOP_UNITS,
  effectiveStopProgress, stopDetailPath, tripDuration, TRIP_STATUS_LABELS, type Stop, type StopOption, type TripDetail, type TripStatus,
} from './tripModel'

const icons = { DI_SAN: Landmark, TRAI_NGHIEM: Sparkles, LUU_TRU: BedDouble, AN_UONG: Utensils }
const leaveMessage = 'Bạn còn thay đổi chưa lưu. Rời trang và bỏ các thay đổi này?'

// The app uses BrowserRouter, not a data router. Cover document exits, links and history traversal.
function useDraftWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const index = history.state?.idx
    const current = location.href
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    function click(event: MouseEvent) {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element ? event.target.closest('a') : null
      if (!link || link.target === '_blank' || link.hasAttribute('download') || link.origin !== location.origin || link.href === location.href) return
      if (!window.confirm(leaveMessage)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    function back(event: PopStateEvent) {
      if (location.href === current || index == null || event.state?.idx == null) return
      if (!window.confirm(leaveMessage)) {
        event.stopImmediatePropagation()
        history.go(index - event.state.idx)
      }
    }
    window.addEventListener('beforeunload', unload)
    window.addEventListener('click', click, true)
    window.addEventListener('popstate', back, true)
    return () => {
      window.removeEventListener('beforeunload', unload)
      window.removeEventListener('click', click, true)
      window.removeEventListener('popstate', back, true)
    }
  }, [dirty])
}

function initialDraft(detail: TripDetail | undefined, direct: StopOption[], day: number) {
  const trip = detail?.hanhTrinh
  const start = trip?.ngayBatDau ?? today()
  const end = trip?.ngayKetThuc ?? start
  const meta = { title: trip?.tieuDe ?? '', status: trip?.trangThai ?? 'LEN_KE_HOACH', start, end, desc: trip?.moTa ?? '' }
  const existing = (detail?.diem ?? []).flatMap(point => savedStop(point, start))
  const seen = new Set(stopsForDay(existing, day).map(s => optionIdentity(s.option.loai, s.option.id)))
  const extra: Stop[] = []
  for (const option of direct) {
    const id = optionIdentity(option.loai, option.id)
    if (seen.has(id) || existing.length + extra.length >= 300 || seen.size >= 100) continue
    seen.add(id)
    extra.push(newStop(option, day, 'import-' + id))
  }
  const extend = extra.length > 0 && day > tripDuration(start, end)
  return {
    baseline: draftSnapshot(meta, existing),
    meta: extend ? { ...meta, end: addDays(start, day - 1) } : meta,
    stops: [...existing, ...extra],
    imported: extra.length,
    extend,
  }
}

export function TripEditor({ detail, direct, initialDay, saved, warning, onSaved, reset, returningToLive, onBackToLive }: {
  detail?: TripDetail; direct: StopOption[]; initialDay: number; saved: boolean; warning: string
  onSaved: (id: number, day: number) => void; reset: () => void
  returningToLive?: boolean; onBackToLive?: () => void
}) {
  const trip = detail?.hanhTrinh
  const [initial] = useState(() => initialDraft(detail, direct, initialDay))
  const [meta, setMeta] = useState(initial.meta)
  const [stops, setStops] = useState(initial.stops)
  const [day, setDay] = useState(initialDay)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerTab, setPickerTab] = useState<PickerTab>('DI_SAN')
  const [pickerSession, setPickerSession] = useState(0)
  const [mapTab, setMapTab] = useState(false)
  const [selected, setSelected] = useState<string>()
  const [conflict, setConflict] = useState(false)
  const [startOpen, setStartOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [dragKey, setDragKey] = useState<string>()
  const [dropKey, setDropKey] = useState<string>()
  const dayStrip = useRef<HTMLDivElement>(null)
  const titleInput = useRef<HTMLInputElement>(null)
  const action = useAction()
  const dirty = initial.baseline !== draftSnapshot(meta, stops)
  useDraftWarning(dirty)

  const { start, end, title, desc, status } = meta
  const duration = tripDuration(start, end)
  const lastDay = Math.max(duration, ...stops.map(s => s.ngay))
  const active = Math.min(day, lastDay)
  const dayStops = stopsForDay(stops, active)
  const date = addDays(start, active - 1)
  const days = Array.from({ length: lastDay }, (_, i) => i + 1)
  const dayBudget = useMemo(() => calcBudget(dayStops), [dayStops])
  const totalBudget = useMemo(() => calcBudget(stops), [stops])

  const mapPoints = useMemo(() => {
    const order = new Map<number, number>()
    return stops.map(({ key, ngay, gio, ghiChu, option }) => {
      const thuTu = (order.get(ngay) ?? 0) + 1
      order.set(ngay, thuTu)
      return {
        key, ngay, thuTu, ngayDuKien: addDays(start, ngay - 1), gioDuKien: gio, ghiChu,
        ten: option.ten, diaChi: option.diaChi, viDo: option.viDo, kinhDo: option.kinhDo,
      }
    })
  }, [stops, start])

  const selectFromMap = useCallback((key: string) => {
    const stop = stops.find(s => s.key === key)
    if (!stop) return
    setDay(stop.ngay)
    setSelected(key)
    if (!window.matchMedia('(max-width: 850px)').matches) {
      requestAnimationFrame(() => document.getElementById('tp-stop-' + key)?.scrollIntoView({ block: 'nearest' }))
    }
  }, [stops])

  useEffect(() => {
    const strip = dayStrip.current
    const target = strip?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (target && strip) strip.scrollLeft = target.offsetLeft - (strip.clientWidth - target.offsetWidth) / 2
  }, [active])

  function openPicker(tab: PickerTab = 'DI_SAN') {
    setPickerTab(tab)
    setPickerSession(s => s + 1)
    setPickerOpen(true)
  }

  function patch(key: string, change: Partial<Stop>) {
    setStops(current => current.map(s => s.key === key ? { ...s, ...change } : s))
  }

  function transition(next: 'DANG_DI' | 'DA_HUY') {
    if (!trip || action.busy || dirty || conflict) return
    void action.run(async () => {
      try {
        await changeTripStatus(trip, next)
        onSaved(trip.hanhTrinhId, active)
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) setConflict(true)
        throw err
      } finally {
        setStartOpen(false)
        setCancelOpen(false)
      }
    }, '')
  }

  function removeStop(stop: Stop) {
    const original = detail?.diem.find(point => point.diemHanhTrinhId === stop.diemHanhTrinhId)
    if (original && effectiveStopProgress(original) !== 'CHUA_DEN'
      && !confirm(`Bỏ “${stop.option.ten}” khỏi lịch trình và tiến độ? Lịch sử check-in và nhật ký vẫn được giữ lại.`)) return
    setStops(stops.filter(s => s.key !== stop.key))
  }

  function save() {
    if (action.busy || conflict) return
    void action.run(async () => {
      if (!title.trim()) {
        titleInput.current?.focus()
        throw new Error('Bạn hãy nhập tên hành trình ở thanh phía trên.')
      }
      if (!start || !end || !addDays(start, 0) || !addDays(end, 0)) {
        throw new Error('Hãy chọn ngày đi và ngày kết thúc.')
      }
      const data = {
        tieuDe: title.trim(), moTa: desc.trim(), ngayBatDau: start, ngayKetThuc: end,
        diem: buildSavePoints(stops, start, end),
      }
      if (trip && !trip.phienBan) { setConflict(true); throw new Error('Thiếu phiên bản của hành trình.') }
      try {
        const result = trip ? await api<{ hanhTrinhId: number }>('/hanh-trinh/' + trip.hanhTrinhId, 'PUT', {
          ...data, phienBan: trip.phienBan, trangThai: status, anhBiaPath: trip.anhBiaPath ?? null, videoPath: trip.videoPath ?? null,
        }) : await api<{ hanhTrinhId: number }>('/hanh-trinh', 'POST', data)
        onSaved(result.hanhTrinhId, active)
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) setConflict(true)
        throw error
      }
    })
  }

  return <div className="tp-page tp-editor">
    <header className="tp-topbar tp-panel">
      <div className="tp-topbar-main">
        <div className="tp-topbar-title">
          <Link className="tp-back-btn" to="/hanh-trinh" aria-label="Quay lại danh sách hành trình" title="Hành trình của tôi">
            <ArrowLeft size={17} />
          </Link>
          <div className="tp-title-wrap">
            <h1 className="sr-only">{title.trim() || 'Hành trình mới'}</h1>
            <label className="tp-title-field">
              <span className="sr-only">Tên hành trình</span>
              <input
                ref={titleInput}
                name="title"
                required
                maxLength={160}
                placeholder="Đặt tên hành trình…"
                value={title}
                onChange={e => setMeta({ ...meta, title: e.target.value })}
              />
              <Pencil size={14} className="tp-title-pencil" aria-hidden="true" />
            </label>
            <div className="tp-topbar-sub" role="status">
              <span className={'tp-state-dot ' + (dirty ? 'is-dirty' : saved || trip ? 'is-saved' : '')} />
              <span>{dirty ? 'Chưa lưu thay đổi' : saved ? 'Đã lưu hành trình' : trip ? TRIP_STATUS_LABELS[status as TripStatus] ?? 'Đã lưu' : 'Bản nháp mới'}</span>
              <span>·</span>
              <span>{duration} ngày</span>
              <span>·</span>
              <span>{stops.length} điểm</span>
              <span>·</span>
              <span>{formatBudget(totalBudget)}</span>
            </div>
          </div>
        </div>

        <div className="tp-topbar-actions">
          {trip && (
            <Link className="tp-subtle-btn" to={'/so-tay?hanhTrinhId=' + trip.hanhTrinhId}>
              <BookOpen size={15} /> Sổ tay
            </Link>
          )}
          <Link className="tp-subtle-btn" to="/tro-ly">
            <Sparkles size={15} /> Trợ lý AI
          </Link>

          <button type="button" className="tp-primary-btn tp-save-btn" onClick={save} disabled={action.busy || conflict}>
            <Save size={16} /> {action.busy ? 'Đang lưu…' : 'Lưu hành trình'}
          </button>
        </div>
      </div>

      <section className="tp-meta-bar" aria-label="Thông tin chuyến đi">
        <div className="tp-drawer-grid">
          <label>Bắt đầu
            <input type="date" required value={start} disabled={action.busy} onChange={e => {
              const next = e.target.value
              const nextEnd = !next ? end
                : next > end ? addDays(next, duration - 1)
                  : dateDistance(next, end) >= 90 ? addDays(next, 89) : end
              setMeta({ ...meta, start: next, end: nextEnd })
            }} />
          </label>
          <label>Kết thúc
            <input type="date" min={start} max={addDays(start, 89)} required value={end} disabled={action.busy}
              onChange={e => setMeta({ ...meta, end: e.target.value })} />
          </label>
          <label>Trạng thái
            <input name="status" readOnly value={TRIP_STATUS_LABELS[status as TripStatus]} />
          </label>
          <label className="tp-drawer-note">Ghi chú chung
            <input name="desc" maxLength={1000} value={desc} disabled={action.busy}
              placeholder="Ngân sách, phương tiện hoặc lưu ý cho cả chuyến…"
              onChange={e => setMeta({ ...meta, desc: e.target.value })} />
          </label>
        </div>
      </section>

      <div className="tp-stage-actions">
        <small>{returningToLive ? 'Các điểm được giữ lại sẽ không mất tiến độ.'
          : !stops.length ? 'Thêm ít nhất một điểm để bắt đầu. Bạn vẫn có thể lưu bản nháp.'
          : !trip || dirty ? 'Lưu hành trình để có thể bắt đầu chuyến đi.'
          : today() === start ? 'Hôm nay là ngày khởi hành theo kế hoạch.' : 'Khi sẵn sàng, hãy bắt đầu để theo dõi từng điểm đến.'}</small>
        {trip && <button type="button" className="tp-ghost-btn" disabled={dirty || action.busy || conflict} onClick={() => setCancelOpen(true)}>Hủy chuyến</button>}
        {returningToLive ? <button type="button" className="tp-outline-btn" onClick={() => {
          if (!dirty || confirm(leaveMessage)) onBackToLive?.()
        }}>Quay lại hành trình</button> : trip && <button type="button" className="tp-primary-btn" disabled={!stops.length || dirty || action.busy || conflict} onClick={() => setStartOpen(true)}>
          <Play size={15} /> Bắt đầu hành trình
        </button>}
      </div>
      <TripConfirmDialog open={startOpen} title={`Sẵn sàng khám phá “${title}”?`} confirmLabel="Bắt đầu hành trình"
        busy={action.busy} onCancel={() => setStartOpen(false)} onConfirm={() => transition('DANG_DI')}>
        <p>{duration} ngày · {stops.length} điểm đến · Dự kiến {formatBudget(totalBudget)}</p>
        {today() < start && <p>Bạn đang bắt đầu sớm hơn ngày dự kiến ({vnDate(start)}).</p>}
        <p>Bạn có thể chỉ đường, check-in hoặc tự đánh dấu đã đi tại từng điểm.</p>
      </TripConfirmDialog>
      <TripConfirmDialog open={cancelOpen} title="Hủy chuyến đi?" confirmLabel="Hủy chuyến" danger
        busy={action.busy} onCancel={() => setCancelOpen(false)} onConfirm={() => transition('DA_HUY')}>
        <p>Bạn có thể khôi phục kế hoạch sau. Thao tác này không hủy các vé trải nghiệm.</p>
      </TripConfirmDialog>
      <Feedback error={action.error} />
      {conflict && <div className="tp-row tp-conflict">
        <span>Bản sửa chưa được ghi đè. Hãy sao chép ghi chú trước khi tải lại.</span>
        <button type="button" className="tp-outline-btn" onClick={() => { if (confirm(leaveMessage)) reset() }}>
          Bỏ bản sửa và tải phiên bản mới nhất
        </button>
      </div>}
    </header>

    {warning && <Feedback error={warning} />}
    {!!direct.length && <p className="tp-import" role="status">
      {initial.imported > 0
        ? `Đã thêm ${initial.imported} điểm vào bản nháp ngày ${initialDay}.`
        : `Tất cả điểm từ liên kết đã có trong ngày ${initialDay} hoặc vượt giới hạn.`}
      {initial.extend && ' Ngày kết thúc đã được kéo dài.'}
      {initial.imported > 0 && direct.length > initial.imported && ' Đã bỏ qua điểm trùng hoặc vượt giới hạn.'} Chỉ ghi thay đổi khi bạn chọn Lưu hành trình.
    </p>}
    {lastDay > duration && (
      <Feedback error="Có điểm sau ngày kết thúc. Hãy mở ngày ngoài lịch để chuyển điểm hoặc kéo dài hành trình." />
    )}

    <fieldset disabled={action.busy} className="tp-fields">
      <div className="tp-mobile-switch" role="group" aria-label="Chế độ xem">
        <button type="button" aria-pressed={!mapTab} onClick={() => setMapTab(false)}><ListOrdered size={16} /> Lịch trình</button>
        <button type="button" aria-pressed={mapTab} onClick={() => setMapTab(true)}><MapIcon size={16} /> Bản đồ</button>
      </div>

      <div className={'tp-workspace ' + (mapTab ? 'show-map' : 'show-list')}>
        <section className="tp-panel tp-planner-card tp-timeline" aria-label="Lịch trình">
          <div className="tp-daybar">
            <div className="tp-days" ref={dayStrip} role="group" aria-label="Lịch theo ngày">
              {days.map(n => {
                const count = stopsForDay(stops, n).length
                return <button
                  type="button"
                  key={n}
                  aria-pressed={active === n}
                  className={n > duration ? 'outside' : ''}
                  onClick={() => { setDay(n); setSelected(undefined) }}
                >
                  <span>Ngày {n} <b>{count}</b></span>
                  <small>{n > duration ? 'Ngoài lịch' : formatShortDate(addDays(start, n - 1))}</small>
                </button>
              })}
            </div>
            <button
              type="button"
              className="tp-add-day-btn"
              disabled={duration >= 90 || !addDays(start, duration)}
              onClick={() => { setMeta({ ...meta, end: addDays(start, duration) }); setDay(duration + 1); setSelected(undefined) }}
              title="Thêm một ngày vào cuối hành trình"
            >
              <Plus size={15} /> Thêm ngày
            </button>
          </div>

          <div className="tp-dayhead">
            <div className="tp-dayhead-copy">
              <h2>Ngày {active} <span>· {vnDate(date)}</span></h2>
              <small>
                {dayStops.length} điểm dừng · dự kiến <strong>{formatBudget(dayBudget)}</strong>
                {dayBudget.unpricedCount > 0 && dayBudget.pricedCount > 0 ? ` (+ ${dayBudget.unpricedCount} chưa có giá)` : ''}
              </small>
            </div>
            <button
              type="button"
              className="tp-primary-btn tp-add-stop-btn"
              disabled={active > duration || dayStops.length >= 100 || stops.length >= 300}
              onClick={() => openPicker('DI_SAN')}
            >
              <Plus size={16} /> Thêm điểm đến
            </button>
          </div>

          <div className="tp-daybody">
            {dayStops.length === 0 ? (
              <div className="tp-empty-stage">
                <div className="tp-empty-emblem" aria-hidden="true">
                  <Compass size={26} />
                </div>
                <h3>Bắt đầu lên lịch cho Ngày {active}</h3>
                <p>Chọn trực tiếp di sản, trải nghiệm, nơi lưu trú hoặc quán ăn từ danh mục. Không cần lưu yêu thích trước.</p>
                <div className="tp-empty-actions">
                  <button
                    type="button"
                    className="tp-primary-btn"
                    disabled={active > duration || stops.length >= 300}
                    onClick={() => openPicker('DI_SAN')}
                  >
                    <Plus size={16} /> Chọn từ danh mục
                  </button>
                  <button
                    type="button"
                    className="tp-outline-btn"
                    disabled={active > duration || stops.length >= 300}
                    onClick={() => openPicker('DA_LUU')}
                  >
                    <Heart size={15} /> Chọn từ Đã lưu
                  </button>
                </div>
              </div>
            ) : (
              <ol className="tp-stop-list">
                {dayStops.map((stop, index) => {
                  const { key, option, gio, ghiChu, soLuong } = stop
                  const Icon = icons[option.loai]
                  return <li
                    key={key}
                    id={'tp-stop-' + key}
                    className={(selected === key ? 'selected ' : '') + (dropKey === key ? 'drop' : '')}
                    onDragOver={e => { if (dragKey) { e.preventDefault(); setDropKey(key) } }}
                    onDrop={e => {
                      e.preventDefault()
                      setStops(reorderDayStops(stops, active, dayStops.findIndex(s => s.key === dragKey), index))
                      setDropKey(undefined); setDragKey(undefined)
                    }}
                  >
                    <button
                      type="button"
                      aria-label={'Xem trên bản đồ: ' + option.ten}
                      className="tp-number"
                      onClick={() => {
                        setSelected(key)
                        if (window.matchMedia('(max-width: 850px)').matches) setMapTab(true)
                      }}
                    >
                      {index + 1}
                    </button>

                    <article className="tp-stop">
                      <div className="tp-stop-head">
                        <div className="tp-thumb"><Cover slug={option.slug ?? ''} path={option.anhBiaPath ?? undefined} alt="" /></div>
                        <div className="tp-stop-info">
                          <span className="tp-stop-kind"><Icon size={12} /> {STOP_KIND_LABELS[option.loai]}</span>
                          <button type="button" className="tp-name" onClick={() => setSelected(key)}>{option.ten}</button>
                          {option.diaChi && <small className="tp-stop-addr">{option.diaChi}</small>}
                        </div>
                        <div className="tp-stop-tools">
                          <span
                            className="tp-grip"
                            draggable
                            title="Kéo để đổi thứ tự"
                            onDragStart={e => {
                              e.dataTransfer.effectAllowed = 'move'
                              e.dataTransfer.setData('text/plain', key)
                              setDragKey(key)
                            }}
                            onDragEnd={() => { setDragKey(undefined); setDropKey(undefined) }}
                          >
                            <GripVertical size={17} />
                          </span>
                          <button type="button" className="tp-icon-btn" aria-label={'Đưa lên: ' + option.ten} title="Đưa lên" disabled={!index}
                            onClick={() => setStops(moveStopByOffset(stops, key, -1))}><ArrowUp size={15} /></button>
                          <button type="button" className="tp-icon-btn" aria-label={'Đưa xuống: ' + option.ten} title="Đưa xuống" disabled={index === dayStops.length - 1}
                            onClick={() => setStops(moveStopByOffset(stops, key, 1))}><ArrowDown size={15} /></button>
                          <button type="button" className="tp-icon-btn tp-danger-icon" aria-label={'Bỏ điểm: ' + option.ten} title="Bỏ điểm"
                            onClick={() => removeStop(stop)}><Trash2 size={15} /></button>
                        </div>
                      </div>

                      <div className="tp-stop-bar">
                        <div className="tp-stop-fields">
                          <label>
                            <span>Giờ</span>
                            <input type="time" step={1} value={gio} onChange={e => patch(key, { gio: e.target.value })} />
                          </label>
                          <label>
                            <span>Ngày</span>
                            <select value={active} onChange={e => {
                              const next = Number(e.target.value)
                              setStops(moveStopToDay(stops, key, next)); setDay(next); setSelected(key)
                            }}>
                              {days.map(n => <option key={n} value={n} disabled={n > duration || stopsForDay(stops, n).length >= 100}>
                                Ngày {n}
                              </option>)}
                            </select>
                          </label>
                          {option.giaVnd != null && option.giaVnd > 0 && (
                            <label>
                              <span>SL ({STOP_UNITS[option.donViTinh ?? ''] ?? 'lượt'})</span>
                              <input type="number" min={1} max={10000} value={soLuong || ''} required
                                onChange={e => patch(key, { soLuong: Number(e.target.value) })} />
                            </label>
                          )}
                        </div>
                        <div className="tp-stop-price">
                          {option.giaVnd != null && option.giaVnd > 0 && soLuong > 1 && (
                            <small>{money(option.giaVnd)} × {soLuong}</small>
                          )}
                          <strong className="tp-stop-cost">
                            {option.giaVnd == null
                              ? 'Chưa có giá'
                              : option.giaVnd === 0
                                ? 'Miễn phí'
                                : money(option.giaVnd * (soLuong > 0 ? soLuong : 0))}
                          </strong>
                        </div>
                      </div>

                      <input
                        className="tp-stop-note"
                        aria-label="Ghi chú điểm đến"
                        placeholder="Thêm ghi chú cho điểm dừng này…"
                        maxLength={500}
                        value={ghiChu}
                        onChange={e => patch(key, { ghiChu: e.target.value })}
                      />

                      {(option.loai === 'DI_SAN' || option.slug || (option.viDo != null && option.kinhDo != null)) && (
                        <div className="tp-stop-actions">
                          {option.loai === 'DI_SAN' && (
                            <Link className="tp-stop-act tp-stop-act-primary" to={'/check-in?diSanId=' + option.id +
                              (returningToLive && trip && stop.diemHanhTrinhId ? `&hanhTrinhId=${trip.hanhTrinhId}&diemHanhTrinhId=${stop.diemHanhTrinhId}` : '')}>
                              <Camera size={13} /> Check-in
                            </Link>
                          )}
                          {option.slug && (
                            <Link className="tp-stop-act" to={stopDetailPath(option.loai, option.slug)!}>
                              <ExternalLink size={13} /> {option.loai === 'TRAI_NGHIEM' ? 'Xem lịch & đăng ký' : 'Xem chi tiết'}
                            </Link>
                          )}
                          {option.viDo != null && option.kinhDo != null && (
                            <a
                              className="tp-stop-act"
                              href={`https://www.google.com/maps/dir/?api=1&destination=${option.viDo},${option.kinhDo}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Navigation size={13} /> Chỉ đường
                            </a>
                          )}
                        </div>
                      )}
                    </article>
                  </li>
                })}
              </ol>
            )}
          </div>

          {stops.length > 0 && (
            <footer className="tp-dayfoot">
              <div className="tp-dayfoot-budget">
                <Wallet size={16} />
                <span>Ngày {active}: <strong>{formatBudget(dayBudget)}</strong></span>
                <span className="tp-sep">·</span>
                <span>Toàn chuyến ({stops.length} điểm): <strong>{formatBudget(totalBudget)}</strong></span>
              </div>
              <button
                type="button"
                className="tp-ghost-btn"
                disabled={active > duration || dayStops.length >= 100 || stops.length >= 300}
                onClick={() => openPicker('DA_LUU')}
              >
                <Heart size={14} /> Thêm từ Đã lưu
              </button>
            </footer>
          )}
        </section>

        <TripMapSection
          points={mapPoints}
          tripId={trip?.hanhTrinhId}
          checkInIds={detail?.checkInIds}
          day={active}
          date={date}
          highlightedKey={selected}
          selectPoint={selectFromMap}
        />
      </div>
    </fieldset>

    <StopPickerDialog
      key={pickerSession}
      open={pickerOpen}
      initialTab={pickerTab}
      day={active}
      dayDateLabel={formatShortDate(date)}
      onClose={() => setPickerOpen(false)}
      existingIdsOnDay={new Set(dayStops.map(s => optionIdentity(s.option.loai, s.option.id)))}
      onConfirm={items => {
        const cap = Math.min(Math.max(0, 300 - stops.length), Math.max(0, 100 - dayStops.length))
        const allowed = items.slice(0, cap)
        if (allowed.length > 0) {
          setStops(current => [...current, ...allowed.map(item => newStop(item, active))])
        }
        setMapTab(false)
      }}
    />
  </div>
}
