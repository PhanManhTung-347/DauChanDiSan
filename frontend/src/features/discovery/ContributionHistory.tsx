import { useState } from 'react'
import {
  Camera, ExternalLink, MapPin, RefreshCw, RotateCcw, ScrollText, Trash2,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, qs } from '../../shared/api'
import type { Page } from '../../shared/types'
import { Empty, Feedback, LoadState, ProtectedPhoto, Status } from '../../shared/ui'
import { useAction, useResource } from '../../shared/hooks'
import { vnDate } from '../../shared/format'
import { CommunityLinks } from '../missions/CommunityLinks'
import type { ContributionCount } from './contributionStatus'
import {
  historyStatusFilters,
  summarizeContributionCounts,
} from './contributionModel'
import type { EnrichedContribution, HistoryStatusFilter } from './contributionModel'

const placePath = (slug: string) => '/di-san/' + encodeURIComponent(slug)
const typeLabel = (row: EnrichedContribution) => row.loai === 'DI_SAN_MOI' ? 'Di sản mới' : 'Tư liệu bổ sung'

export function PublicationLinks({ row }: { row: EnrichedContribution }) {
  if (row.trangThai !== 'DA_DUYET' || !row.diSanCongKhaiId) return null
  if (!row.slugDiSan) return <p style={{ margin: 0, fontSize: '.8rem' }}>Hồ sơ di sản hiện không còn công khai.</p>
  const path = placePath(row.slugDiSan)
  return (
    <div className="inline">
      {row.loai === 'DI_SAN_MOI' ? (
        <Link className="text-link" to={path}>Mở hồ sơ di sản <ExternalLink size={13} /></Link>
      ) : (
        <>
          {row.tuLieuCongKhai && row.tuLieuId
            ? <Link className="text-link" to={`${path}#tu-lieu-${row.tuLieuId}`}>Xem tư liệu đã đăng <ExternalLink size={13} /></Link>
            : <small>Tư liệu hiện không công khai.</small>}
          {row.anhTrongThuVien && <Link className="text-link" to={path + '#thu-vien'}>Mở thư viện ảnh <ExternalLink size={13} /></Link>}
        </>
      )}
    </div>
  )
}

function SubmittedDetails({ row }: { row: EnrichedContribution }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="ct-details" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Xem bài đã gửi</summary>
      {open && (
        <div className="ct-details-body">
          <p className="prose">{row.noiDung}</p>
          {row.diaChi && (
            <small>
              Địa chỉ: {row.diaChi}
              {row.viDo != null && row.kinhDo != null ? ` (${row.viDo}, ${row.kinhDo})` : ''}
            </small>
          )}
          {row.urlNguon && /^https?:\/\//i.test(row.urlNguon) && (
            <a className="text-link" href={row.urlNguon} target="_blank" rel="noreferrer">
              Nguồn đã gửi <ExternalLink size={13} />
            </a>
          )}
          {row.anhPath && <ProtectedPhoto path={row.anhPath} alt={'Ảnh đã gửi: ' + row.tieuDe} />}
        </div>
      )}
    </details>
  )
}

type Props = {
  diSanId?: number
  refreshVersion: number
  onRetryRejected: (row: EnrichedContribution) => void
}

export function ContributionHistory({ diSanId, refreshVersion, onRetryRejected }: Props) {
  const [passportVersion, setPassportVersion] = useState(0)
  const [statusFilter, setStatusFilter] = useState<HistoryStatusFilter>('')
  const [page, setPage] = useState(1)
  const [confirmWithdrawId, setConfirmWithdrawId] = useState<number | null>(null)
  const withdrawal = useAction()

  const mine = useResource<Page<EnrichedContribution>>(
    '/dong-gop-di-san/toi' + qs({ trang: page, trangThai: statusFilter || null }),
  )
  const counts = useResource<ContributionCount[]>('/dong-gop-di-san/toi/thong-ke')
  const summary = summarizeContributionCounts(counts.data)

  function reloadAll() {
    mine.reload()
    counts.reload()
    setPassportVersion(v => v + 1)
  }

  function changeFilter(next: HistoryStatusFilter) {
    setStatusFilter(next)
    setPage(1)
    setConfirmWithdrawId(null)
  }

  async function confirmWithdraw(id: number) {
    await withdrawal.run(async () => {
      try {
        await api('/dong-gop-di-san/' + id + '/rut', 'PUT')
      } finally {
        setConfirmWithdrawId(null)
        reloadAll()
      }
    }, 'Đã rút đóng góp. Bài không được công bố.')
  }

  const totalPages = mine.data ? Math.max(1, Math.ceil(mine.data.tong / mine.data.kichThuoc)) : 1

  return (
    <aside className="ct-panel" id="bai-cua-toi" aria-labelledby="ct-history-heading">
      <div className="ct-panel-head">
        <div>
          <span className="ct-eyebrow"><span /> HỒ SƠ CÁ NHÂN</span>
          <h2 id="ct-history-heading"><ScrollText size={21} /> Bài của tôi</h2>
        </div>
        <button type="button" className="button quiet ct-btn-compact" onClick={reloadAll}>
          <RefreshCw size={14} /> Cập nhật
        </button>
      </div>

      <CommunityLinks key={`${passportVersion}-${refreshVersion}`} page="contributions" diSanId={diSanId} />

      <div className="ct-history-filters" role="group" aria-label="Lọc lịch sử đóng góp theo trạng thái">
        {historyStatusFilters.map(([key, label]) => {
          const count = key === '' ? summary.total : (counts.data ? (summary.byStatus[key] ?? 0) : undefined)
          return (
            <button
              key={key || 'all'}
              type="button"
              className="ct-filter-pill"
              aria-pressed={statusFilter === key}
              onClick={() => changeFilter(key)}
            >
              {label}
              {count !== undefined && <span>{count}</span>}
            </button>
          )
        })}
      </div>

      <Feedback error={withdrawal.error} message={withdrawal.message} />
      <LoadState {...mine} retry={reloadAll} />

      <div className="ct-history-list">
        {mine.data?.muc.map(row => {
          const isWithdrawing = confirmWithdrawId === row.dongGopId
          return (
            <article className={`ct-history-card state-${row.trangThai.toLowerCase()}`} key={row.dongGopId}>
              <div className="ct-history-card-top">
                <span className="ct-history-id">#{row.dongGopId} · {typeLabel(row)}</span>
                <Status value={row.trangThai} />
              </div>

              <h3>{row.tieuDe}</h3>

              <div className="ct-history-meta">
                <span>Gửi ngày {vnDate(row.taoLucUtc)}</span>
                {row.tenDiSan && <span><MapPin size={13} /> {row.tenDiSan}</span>}
                {row.tenTinhThanh && <span><MapPin size={13} /> {row.tenTinhThanh}</span>}
                {row.tenLoaiDiSan && <span>{row.tenLoaiDiSan}</span>}
                {row.anhPath && <span><Camera size={13} /> Có ảnh</span>}
                {row.duyetLucUtc && <span>Xử lý {vnDate(row.duyetLucUtc)}</span>}
              </div>

              <SubmittedDetails row={row} />
              <PublicationLinks row={row} />

              {row.lyDo && (
                <div className="ct-reject-box" role="note">
                  <strong>Lý do từ chối từ Ban văn hóa</strong>
                  <span>{row.lyDo}</span>
                </div>
              )}

              {row.trangThai === 'CHO_DUYET' && (
                isWithdrawing ? (
                  <div className="ct-withdraw-confirm">
                    <p>Rút bài đóng góp #{row.dongGopId}? Bài đã rút sẽ không được kiểm duyệt hay công bố.</p>
                    <div className="inline">
                      <button
                        type="button"
                        className="button primary ct-btn-compact"
                        disabled={withdrawal.busy}
                        onClick={() => void confirmWithdraw(row.dongGopId)}
                      >
                        {withdrawal.busy ? 'Đang rút…' : 'Xác nhận rút bài'}
                      </button>
                      <button
                        type="button"
                        className="button outline ct-btn-compact"
                        disabled={withdrawal.busy}
                        onClick={() => setConfirmWithdrawId(null)}
                      >
                        Giữ nguyên
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="ct-history-actions">
                    <button
                      type="button"
                      className="button quiet ct-btn-compact"
                      disabled={withdrawal.busy}
                      onClick={() => setConfirmWithdrawId(row.dongGopId)}
                    >
                      <Trash2 size={14} /> Rút bài
                    </button>
                  </div>
                )
              )}

              {row.trangThai === 'TU_CHOI' && (
                <div className="ct-history-actions">
                  <button
                    type="button"
                    className="button outline ct-btn-compact"
                    onClick={() => onRetryRejected(row)}
                  >
                    <RotateCcw size={14} /> Tạo bản gửi lại
                  </button>
                </div>
              )}
            </article>
          )
        })}
      </div>

      {mine.data?.tong === 0 && (
        <Empty title={statusFilter ? 'Không có đóng góp ở trạng thái này.' : 'Chưa có bài đóng góp.'}>
          {statusFilter && (
            <button type="button" className="button outline ct-btn-compact" onClick={() => changeFilter('')}>
              Xem tất cả bài của tôi
            </button>
          )}
        </Empty>
      )}

      {mine.data && (totalPages > 1 || mine.data.trang > 1) && (
        <div className="pager">
          <button
            type="button"
            className="button outline ct-btn-compact"
            disabled={mine.data.trang <= 1}
            onClick={() => setPage(mine.data!.trang - 1)}
          >
            Trước
          </button>
          <span>Trang {mine.data.trang} / {totalPages}</span>
          <button
            type="button"
            className="button outline ct-btn-compact"
            disabled={mine.data.trang >= totalPages}
            onClick={() => setPage(mine.data!.trang + 1)}
          >
            Sau
          </button>
        </div>
      )}
    </aside>
  )
}
