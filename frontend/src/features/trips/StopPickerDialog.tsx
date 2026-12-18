import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  BedDouble,
  Check,
  Heart,
  Landmark,
  MapPin,
  Search,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react'
import { qs } from '../../shared/api'
import { money } from '../../shared/format'
import { useResource } from '../../shared/hooks'
import { Cover, LoadState } from '../../shared/ui'
import {
  optionIdentity,
  STOP_KIND_LABELS,
  STOP_UNITS,
  type StopKind,
  type StopOption,
} from './tripModel'

export type PickerTab = StopKind | 'DA_LUU'

const PICKER_TABS: { id: PickerTab; label: string; icon: typeof Landmark }[] = [
  { id: 'DI_SAN', label: 'Di sản', icon: Landmark },
  { id: 'TRAI_NGHIEM', label: 'Trải nghiệm', icon: Sparkles },
  { id: 'LUU_TRU', label: 'Lưu trú', icon: BedDouble },
  { id: 'AN_UONG', label: 'Ăn uống', icon: Utensils },
  { id: 'DA_LUU', label: 'Đã lưu', icon: Heart },
]

type Props = {
  open: boolean
  initialTab?: PickerTab
  day: number
  dayDateLabel: string
  existingIdsOnDay: ReadonlySet<string>
  onClose: () => void
  onConfirm: (selected: StopOption[]) => void
}

export function StopPickerDialog({
  open,
  initialTab = 'DI_SAN',
  day,
  dayDateLabel,
  existingIdsOnDay,
  onClose,
  onConfirm,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [tab, setTab] = useState<PickerTab>(initialTab)
  const [inputQuery, setInputQuery] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [selectedMap, setSelectedMap] = useState<Map<string, StopOption>>(() => new Map())

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  const endpoint = useMemo(() => {
    if (!open) return null
    if (tab === 'DA_LUU') {
      return '/hanh-trinh/danh-muc-diem' + qs({ daLuu: 'true', q: query || undefined, trang: page })
    }
    return '/hanh-trinh/danh-muc-diem' + qs({ loai: tab, q: query || undefined, trang: page })
  }, [open, tab, query, page])

  const catalog = useResource<{ muc: StopOption[]; coTrangSau: boolean }>(endpoint)
  const selectedList = useMemo(() => [...selectedMap.values()], [selectedMap])

  function handleClose() {
    setSelectedMap(new Map())
    onClose()
  }

  function toggleOption(option: StopOption) {
    const id = optionIdentity(option.loai, option.id)
    setSelectedMap(current => {
      const next = new Map(current)
      if (next.has(id)) next.delete(id)
      else next.set(id, option)
      return next
    })
  }

  function handleConfirm() {
    if (selectedList.length === 0) return
    onConfirm(selectedList)
    setSelectedMap(new Map())
    onClose()
  }

  function switchTab(nextTab: PickerTab) {
    setTab(nextTab)
    setPage(1)
  }

  return (
    <dialog
      ref={dialogRef}
      className="tp-dialog"
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault()
        handleClose()
      }}
      onClick={event => {
        if (event.target === dialogRef.current) handleClose()
      }}
    >
      <div className="tp-dialog-shell">
        <header className="tp-dialog-head">
          <div>
            <p className="tp-eyebrow"><span /> DANH MỤC ĐIỂM ĐẾN</p>
            <h2 id={titleId}>Thêm điểm cho Ngày {day}{dayDateLabel ? ` · ${dayDateLabel}` : ''}</h2>
          </div>
          <button
            type="button"
            className="tp-icon-btn"
            aria-label="Đóng hộp thoại chọn điểm"
            onClick={handleClose}
          >
            <X size={20} />
          </button>
        </header>

        <div className="tp-dialog-controls">
          <div className="tp-picker-tabs" role="tablist" aria-label="Nhóm điểm đến">
            {PICKER_TABS.map(item => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  type="button"
                  role="tab"
                  key={item.id}
                  aria-selected={active}
                  className={'tp-picker-tab' + (active ? ' is-active' : '')}
                  onClick={() => switchTab(item.id)}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>

          <form
            className="tp-picker-search"
            onSubmit={event => {
              event.preventDefault()
              setQuery(inputQuery.trim())
              setPage(1)
            }}
          >
            <label className="tp-search-field">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={inputQuery}
                maxLength={100}
                aria-label="Tìm điểm theo tên, địa chỉ hoặc tỉnh thành"
                placeholder="Tìm theo tên, địa chỉ hoặc tỉnh thành…"
                onChange={event => {
                  const val = event.target.value
                  setInputQuery(val)
                  if (!val.trim() && query) {
                    setQuery('')
                    setPage(1)
                  }
                }}
              />
            </label>
            <button type="submit" className="tp-outline-btn">Tìm</button>
          </form>
        </div>

        <div className="tp-dialog-body">
          <LoadState {...catalog} retry={catalog.reload} />

          {!catalog.loading && !catalog.error && catalog.data?.muc.length === 0 && (
            <div className="tp-empty-inline">
              {tab === 'DA_LUU' ? (
                <p>
                  {query
                    ? 'Không tìm thấy mục đã lưu khớp từ khóa này.'
                    : 'Bạn chưa lưu điểm đến nào trong mục yêu thích. Hãy khám phá di sản, trải nghiệm hoặc dịch vụ và bấm Lưu.'}
                </p>
              ) : (
                <p>Không tìm thấy điểm phù hợp với từ khóa hiện tại.</p>
              )}
            </div>
          )}

          <div className="tp-picker-grid">
            {catalog.data?.muc.map(option => {
              const key = optionIdentity(option.loai, option.id)
              const selected = selectedMap.has(key)
              const inDay = existingIdsOnDay.has(key)
              const unit = STOP_UNITS[option.donViTinh ?? ''] ?? 'lượt'
              return (
                <button
                  type="button"
                  key={key}
                  className={'tp-picker-card' + (selected ? ' is-selected' : '')}
                  aria-pressed={selected}
                  onClick={() => toggleOption(option)}
                >
                  <div className="tp-picker-thumb">
                    <Cover slug={option.slug ?? ''} path={option.anhBiaPath ?? undefined} alt="" />
                    <span className={'tp-kind-chip kind-' + option.loai.toLowerCase()}>
                      {STOP_KIND_LABELS[option.loai]}
                    </span>
                    <span className={'tp-check-circle' + (selected ? ' is-checked' : '')} aria-hidden="true">
                      {selected && <Check size={14} strokeWidth={3} />}
                    </span>
                  </div>
                  <div className="tp-picker-info">
                    <strong>
                      {option.ten}
                    </strong>
                    {(option.diaChi || option.tinhThanh) && (
                      <small className="tp-picker-addr">
                        <MapPin size={12} aria-hidden="true" />
                        <span>{option.diaChi || option.tinhThanh}</span>
                      </small>
                    )}
                    <div className="tp-picker-meta">
                      <span className="tp-picker-price">
                        {option.giaVnd == null
                          ? 'Chưa có giá'
                          : option.giaVnd === 0
                            ? 'Miễn phí'
                            : `${money(option.giaVnd)} / ${unit}`}
                      </span>
                      {inDay && <span className="tp-in-day-tag">Đã có ngày {day}</span>}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          {(page > 1 || catalog.data?.coTrangSau) && (
            <div className="tp-dialog-pager">
              <button
                type="button"
                className="tp-ghost-btn"
                disabled={page <= 1}
                onClick={() => setPage(current => current - 1)}
              >
                Trang trước
              </button>
              <span>Trang {page}</span>
              <button
                type="button"
                className="tp-ghost-btn"
                disabled={!catalog.data?.coTrangSau}
                onClick={() => setPage(current => current + 1)}
              >
                Trang sau
              </button>
            </div>
          )}
        </div>

        <footer className="tp-dialog-foot">
          <div className="tp-dialog-selection">
            <strong>{selectedList.length > 0 ? `Đã chọn ${selectedList.length} điểm` : 'Chưa chọn điểm nào'}</strong>
            {selectedList.length > 0 && (
              <button
                type="button"
                className="tp-text-btn"
                onClick={() => setSelectedMap(new Map())}
              >
                Bỏ chọn
              </button>
            )}
          </div>
          <div className="tp-dialog-actions">
            <button type="button" className="tp-outline-btn" onClick={handleClose}>Hủy</button>
            <button
              type="button"
              className="tp-primary-btn"
              disabled={selectedList.length === 0}
              onClick={handleConfirm}
            >
              {selectedList.length > 0
                ? `Thêm ${selectedList.length} điểm vào Ngày ${day}`
                : `Thêm vào Ngày ${day}`}
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
