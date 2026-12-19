import { useRef, useState } from 'react'
import { ArrowDown, ArrowUpRight, BookOpenCheck, Check, Compass, Feather, Image, MapPin, RefreshCw, ScrollText, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, ApiError, qs } from '../../shared/api'
import type { HeritageDetail, Page } from '../../shared/types'
import { Cover, Empty, Feedback, LoadState, ProtectedPhoto, Status } from '../../shared/ui'
import { vietmapLiveUrl } from '../../shared/vietmapBaseLayer'
import { useAction, useResource } from '../../shared/hooks'
import { vnDate } from '../../shared/format'
import { useSession } from '../accounts/session'
import { contributionCountsPath, contributionStatuses, type ContributionCount } from './contributionStatus'
import './moderation.css'
import { createInitialDraft, draftFromRejected } from './contributionModel'
import type { ContributionDraft, ContributionStep, EnrichedContribution } from './contributionModel'
import { ContributionWizard } from './ContributionWizard'
import { ContributionHistory, PublicationLinks } from './ContributionHistory'
import './contributions.css'

const moderationPath = '/quan-tri/dong-gop-di-san'
const placePath = (slug: string) => '/di-san/' + encodeURIComponent(slug)
const typeLabel = (row: EnrichedContribution) => row.loai === 'DI_SAN_MOI' ? 'Di sản mới' : 'Tư liệu bổ sung'

export function ContributionsPage() {
  const [params] = useSearchParams()
  const target = params.get('diSanId')
  const [draft, setDraft] = useState<ContributionDraft>(() => createInitialDraft(target))
  const [step, setStep] = useState<ContributionStep>(1)
  const [image, setImage] = useState<File | null>(null)
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [historyVersion, setHistoryVersion] = useState(0)

  function handleRetryRejected(row: EnrichedContribution) {
    setDraft(draftFromRejected(row))
    setImage(null)
    setRequestId(crypto.randomUUID())
    setStep(1)
    requestAnimationFrame(() => {
      document.getElementById('bieu-mau-dong-gop')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  function handleCancelRetry() {
    setDraft(createInitialDraft(target))
    setImage(null)
    setRequestId(crypto.randomUUID())
    setStep(1)
  }

  function handleSubmitted() {
    setDraft(createInitialDraft(target))
    setImage(null)
    setRequestId(crypto.randomUUID())
    setStep(1)
    setHistoryVersion(v => v + 1)
  }

  return (
    <div className="ct-page">
      <header className="ct-hero">
        <div className="ct-hero-copy">
          <span className="ct-eyebrow"><span /> TƯ LIỆU CỘNG ĐỒNG · DẤU CHÂN DI SẢN</span>
          <h1>
            Góp một dấu chân
            <span>Lưu giữ ký ức, <em>nối dài hồ sơ di sản.</em></span>
          </h1>
          <p>
            Đề xuất một điểm di sản mới hoặc bổ sung tư liệu, câu chuyện và hình ảnh thực tế.
            Mọi đóng góp đều được Ban văn hóa đối chiếu cẩn trọng trước khi công bố.
          </p>
          <div className="ct-hero-actions">
            <a className="button primary" href="#bieu-mau-dong-gop">
              Bắt đầu đóng góp <ArrowDown size={16} />
            </a>
            <a className="button outline" href="#bai-cua-toi">
              <ScrollText size={16} /> Theo dõi bài của tôi
            </a>
          </div>
        </div>
        <div className="ct-hero-visual">
          <img
            src="/images/di-san/thien-mu.webp"
            alt="Chùa Thiên Mụ soi bóng bên dòng sông Hương"
            fetchPriority="high"
          />
          <span className="ct-hero-stamp" aria-hidden="true">
            <Compass size={26} strokeWidth={1.2} />
            <span>TƯ LIỆU<br />CỘNG ĐỒNG</span>
          </span>
          <div className="ct-hero-caption">
            <Feather size={16} />
            <div>
              <strong>Ghi chép từ những chuyến đi</strong>
              <small>ĐỐI CHIẾU · KIỂM DUYỆT · CÔNG BỐ</small>
            </div>
          </div>
        </div>
      </header>

      <div className="ct-guide-strip" aria-label="Ba bước đóng góp">
        <span><Feather size={17} /><b>01</b> Chọn loại & viết nội dung</span>
        <span><MapPin size={17} /><b>02</b> Ghim bản đồ & đính kèm ảnh</span>
        <span><BookOpenCheck size={17} /><b>03</b> Xem trước & gửi Ban văn hóa</span>
      </div>

      <div className="ct-layout">
        <ContributionWizard
          targetDiSanId={target}
          draft={draft}
          step={step}
          image={image}
          requestId={requestId}
          onDraftChange={setDraft}
          onStepChange={setStep}
          onImageChange={setImage}
          onCancelRetry={handleCancelRetry}
          onSubmitted={handleSubmitted}
        />

        <ContributionHistory key={historyVersion}
          diSanId={draft.type === 'BO_SUNG' ? Number(draft.heritageId) || undefined : undefined}
          refreshVersion={historyVersion}
          onRetryRejected={handleRetryRejected}
        />
      </div>
    </div>
  )
}

function Pager({ list, change }: { list: Page<EnrichedContribution>; change: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(list.tong / list.kichThuoc))
  if (pages === 1 && list.trang === 1) return null
  return (
    <div className="pager">
      <button className="button outline" disabled={list.trang <= 1} onClick={() => change(list.trang - 1)}>Trước</button>
      <span>Trang {list.trang} / {pages}</span>
      <button className="button outline" disabled={list.trang >= pages} onClick={() => change(list.trang + 1)}>Sau</button>
    </div>
  )
}

export function ModerationPage() {
  const [params, setParams] = useSearchParams()
  const status = contributionStatuses.find(([key]) => key === params.get('trangThai'))?.[0] ?? 'CHO_DUYET'
  const counts = useResource<ContributionCount[]>(contributionCountsPath)
  return <div className="ct-mod-page">
    <header className="mod-heading">
      <h1>Duyệt tư liệu cộng đồng</h1>
      <div className="mod-tabs" role="group" aria-label="Lọc theo trạng thái">
        {contributionStatuses.map(([key, label]) => (
          <button type="button" aria-pressed={status === key} key={key} onClick={() => setParams({ trangThai: key })}>
            {label} {counts.data && <span>{counts.data.find(c => c.trangThai === key)?.soLuong ?? 0}</span>}
          </button>
        ))}
      </div>
    </header>
    <ModerationQueue key={status} status={status} refreshCounts={counts.reload} />
  </div>
}

function ModerationQueue({ status, refreshCounts }: { status: string; refreshCounts: () => void }) {
  const [page, setPage] = useState(1)
  const [id, select] = useState<number>()
  const [decision, setDecision] = useState<EnrichedContribution>()
  const queue = useResource<Page<EnrichedContribution>>(moderationPath + qs({ trangThai: status, trang: page }))
  const selected = queue.data?.muc.find(x => x.dongGopId === id) ?? queue.data?.muc[0]
  const similar = selected && status === 'CHO_DUYET' ? queue.data?.muc.filter(r =>
    r.dongGopId !== selected.dongGopId && r.diSanId === selected.diSanId && r.tinhThanhId === selected.tinhThanhId &&
    r.tieuDe === selected.tieuDe && r.noiDung === selected.noiDung) : undefined
  const panel = useRef<HTMLElement>(null)
  const heading = useRef<HTMLDivElement>(null)
  const [conflict, setConflict] = useState('')

  function refresh() {
    refreshCounts()
    queue.reload()
  }

  function resolved(saved?: EnrichedContribution, error = '') {
    setDecision(saved)
    setConflict(error)
    select(undefined)
    if (saved && page > 1 && queue.data?.muc.length === 1) setPage(page - 1)
    refresh()
    requestAnimationFrame(() => heading.current?.scrollIntoView({ block: 'start' }))
  }

  const lastPage = queue.data && Math.max(1, Math.ceil(queue.data.tong / queue.data.kichThuoc))
  if (lastPage && page > lastPage) setPage(lastPage)

  return <div ref={heading}>
    <Feedback error={conflict} />
    {decision && <section className="mod-result" role="status">
      <Status value={decision.trangThai} /> <strong>#{decision.dongGopId} · {decision.tieuDe}</strong>
      {decision.lyDo && <p>Lý do từ chối: {decision.lyDo}</p>}
      <PublicationLinks row={decision} />
    </section>}
    <LoadState {...queue} retry={refresh} />
    {queue.data && !selected && <Empty title="Không có bài trong mục này."><button className="button quiet" onClick={refresh}>Cập nhật danh sách</button></Empty>}
    {queue.data && selected && <div className="mod-grid">
      <section className="mod-inbox" aria-label="Danh sách đóng góp">
        <div className="mod-toolbar"><h2>Danh sách bài gửi</h2>
          <button type="button" aria-label="Cập nhật danh sách" title="Cập nhật danh sách" onClick={refresh}><RefreshCw size={16} /></button>
        </div>
        <div className="mod-list">
          {queue.data.muc.map(row => <button type="button" key={row.dongGopId} className="mod-row"
            aria-pressed={row.dongGopId === selected.dongGopId}
            onClick={() => {
              select(row.dongGopId); setDecision(undefined); setConflict('')
              requestAnimationFrame(() => {
                panel.current?.focus({ preventScroll: true })
                if (matchMedia('(max-width: 800px)').matches || (panel.current?.getBoundingClientRect().top ?? 0) < 0)
                  panel.current?.scrollIntoView({ block: 'start' })
              })
            }}>
            <small><b>#{row.dongGopId}</b> {typeLabel(row)} {row.anhPath && <Image size={14} aria-label="Có ảnh" />}</small>
            <strong>{row.tieuDe}</strong>
            <small><span>{row.tenNguoiGui || `Thành viên #${row.nguoiDungId}`}</span><time>{vnDate(row.taoLucUtc)}</time></small>
          </button>)}
        </div>
        <Pager list={queue.data} change={n => { setPage(n); select(undefined) }} />
      </section>
      <section ref={panel} className="mod-detail" tabIndex={-1} aria-label="Chi tiết bài gửi">
        {decision?.dongGopId !== selected.dongGopId && <ReviewPanel key={selected.dongGopId} row={selected} similar={similar}
          onDecision={resolved} refreshQueue={message => resolved(undefined, message)} />}
      </section>
    </div>}
  </div>
}

function ReviewPanel({
  row,
  similar,
  onDecision,
  refreshQueue,
}: {
  row: EnrichedContribution
  similar?: EnrichedContribution[]
  onDecision: (row: EnrichedContribution) => void
  refreshQueue: (message: string) => void
}) {
  const { profile } = useSession()
  const supplement = row.loai === 'BO_SUNG'
  const pending = row.trangThai === 'CHO_DUYET'
  const original = useResource<HeritageDetail>(supplement && row.slugDiSan ? placePath(row.slugDiSan) : null)
  const place = original.data?.diSan
  const [reason, setReason] = useState('')
  const [slug, setSlug] = useState(() => row.tieuDe.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').slice(0, 160).replace(/^-|-$/g, ''))
  const [mode, setMode] = useState<'approve' | 'reject'>()
  const [photoReady, setPhotoReady] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const own = profile?.nguoiDungId === row.nguoiDungId
  const action = useAction()
  const canPublish = (!supplement || (!!place && place.diSanId === row.diSanId)) && (!row.anhPath || photoReady)

  async function decide(approve: boolean) {
    await action.run(async () => {
      if (approve && !canPublish) throw Error('Cần đối chiếu hồ sơ và xem được ảnh gửi kèm trước khi công bố.')
      if (approve && !supplement && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim())) {
        throw Error('Nhập slug gồm chữ thường không dấu, số và dấu gạch nối.')
      }
      if (!approve && !reason.trim()) throw Error('Hãy ghi lý do để thành viên biết vì sao bài bị từ chối.')
      try {
        const saved = await api<EnrichedContribution>(`${moderationPath}/${row.dongGopId}/duyet`, 'PUT', {
          quyetDinh: approve ? 'DA_DUYET' : 'TU_CHOI',
          slug: approve && !supplement ? slug.trim() : null,
          lyDo: approve ? null : reason.trim(),
        })
        onDecision(saved)
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          const current = await api<EnrichedContribution>(`${moderationPath}/${row.dongGopId}`).catch(() => null)
          if (current && current.trangThai !== 'CHO_DUYET') refreshQueue(error.message)
        }
        throw error
      }
    })
  }

  return <>
    <div className="mod-meta"><span>#{row.dongGopId} · {typeLabel(row)}</span><Status value={row.trangThai} /></div>
    <h2>{row.tieuDe}</h2>
    <p className="mod-byline">{row.tenNguoiGui || `Thành viên #${row.nguoiDungId}`} · {vnDate(row.taoLucUtc)}</p>
    {!supplement && <div className="mod-address">
      <strong>{row.tenLoaiDiSan} · {row.tenTinhThanh}</strong>
      <p>{row.diaChi}</p>
      <a className="text-link" href={vietmapLiveUrl(row.viDo, row.kinhDo, 17)} target="_blank" rel="noreferrer">
        <MapPin size={15} /> {row.viDo}, {row.kinhDo} <ArrowUpRight size={14} />
      </a>
    </div>}
    <p className="mod-text">{row.noiDung}</p>
    {!!similar?.length && <p className="mod-similar" role="note">Trùng tiêu đề và nội dung với {similar.map(r => `#${r.dongGopId}`).join(', ')}. Hãy kiểm tra ảnh và nguồn trước khi duyệt.</p>}
    {row.urlNguon && /^https?:\/\//i.test(row.urlNguon) && <a href={row.urlNguon} target="_blank" rel="noreferrer" className="text-link">Nguồn: {row.urlNguon}</a>}
    {row.anhPath && (pending || row.trangThai === 'DA_DUYET') && <figure className="mod-photo">
      <ProtectedPhoto key={attempt} path={row.anhPath} alt={'Ảnh đề xuất: ' + row.tieuDe} onReady={() => setPhotoReady(true)} />
      {!photoReady && <button type="button" className="button quiet" onClick={() => setAttempt(n => n + 1)}>Tải lại ảnh</button>}
    </figure>}
    {supplement && <section className="mod-original">
      <LoadState {...original} retry={original.reload} />
      {place && <>
        <Link to={placePath(place.slug)} target="_blank" rel="noreferrer">
          <Cover slug={place.slug} path={place.anhBiaPath} alt="" />
          <span><small>HỒ SƠ GỐC</small><strong>{place.ten}</strong>{place.loaiDiSan} · {place.tinhThanh}</span>
          <ArrowUpRight size={18} />
        </Link>
        <details><summary>Đối chiếu nội dung gốc</summary><p>{place.diaChi}</p><p>{place.tomTat}</p></details>
      </>}
      {!row.slugDiSan && <p>Di sản gốc không còn công khai. Không thể công bố bổ sung.</p>}
    </section>}
    {row.lyDo && <p>Lý do từ chối: {row.lyDo}</p>}
    {row.duyetLucUtc && <p className="mod-byline">Ngày xử lý: {vnDate(row.duyetLucUtc)}</p>}
    <PublicationLinks row={row} />
    {pending && (own ? <p>Bạn là người gửi. Một cán bộ khác phải xử lý đóng góp này.</p> :
      <div className="mod-decision">
        {mode === 'approve' && <>
          <p>{supplement ? `Thêm nội dung vào mục Tư liệu của ${place?.ten}${row.anhPath ? ' và ảnh vào thư viện' : ''}. Giữ nguyên bài viết và ảnh bìa.`
            : `Tạo trang di sản công khai mới${row.anhPath ? ' với ảnh gửi kèm làm ảnh bìa' : ''}.`}</p>
          {!supplement && <label>Đường dẫn trang di sản
            <input value={slug} onChange={e => setSlug(e.target.value)} maxLength={160} placeholder="vi-du-di-san-moi" />
            <small>/di-san/{slug}</small>
          </label>}
        </>}
        {mode === 'reject' && <label>Lý do từ chối gửi cho thành viên
          <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={3} required />
        </label>}
        <div className="mod-actions">
          {!mode ? <>
            <button className="button primary" disabled={!canPublish} onClick={() => setMode('approve')}><Check size={16} /> Duyệt và công bố</button>
            <button className="button outline" onClick={() => setMode('reject')}><X size={16} /> Từ chối</button>
          </> : <>
            <button className="button primary" disabled={action.busy || (mode === 'approve' ? !canPublish : !reason.trim())} onClick={() => void decide(mode === 'approve')}>
              {action.busy ? 'Đang xử lý…' : mode === 'approve' ? 'Xác nhận công bố' : 'Xác nhận từ chối'}
            </button>
            <button className="button quiet" disabled={action.busy} onClick={() => { setMode(undefined); action.clearError() }}>Hủy</button>
          </>}
        </div>
        <Feedback error={action.error} />
      </div>)}
  </>
}
