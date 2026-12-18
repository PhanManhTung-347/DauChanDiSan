import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle, ArrowLeft, ArrowRight, BookPlus, Camera, Check, CheckCircle2,
  CirclePlus, ExternalLink, Landmark, Link2, MapPin, Pencil, RotateCcw, Search, X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, qs, upload } from '../../shared/api'
import type { Catalog, Heritage, Page } from '../../shared/types'
import { Feedback, LoadState, ProtectedPhoto } from '../../shared/ui'
import { useAction, useResource } from '../../shared/hooks'
import { ContributionMapPicker } from './ContributionMapPicker'
import { ContributionPhotoDropzone } from './ContributionPhotoDropzone'
import {
  buildSubmissionPayload,
  filterHeritageChoices,
  hasErrors,
  MAX_ADDRESS_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_URL_LENGTH,
  parseCoordinate,
  validateAll,
  validateImageFile,
  validateStep1,
  validateStep2,
} from './contributionModel'
import type {
  ContributionDraft,
  ContributionStep,
  ContributionType,
  ContributionValidationErrors,
} from './contributionModel'

const placePath = (slug: string) => '/di-san/' + encodeURIComponent(slug)

const steps: ReadonlyArray<{ num: ContributionStep; title: string; subtitle: string }> = [
  { num: 1, title: 'Loại & Nội dung', subtitle: 'Thông tin chính' },
  { num: 2, title: 'Vị trí & Ảnh', subtitle: 'Bản đồ, nguồn, ảnh' },
  { num: 3, title: 'Xem trước & Gửi', subtitle: 'Kiểm tra trước khi gửi' },
]

type Props = {
  targetDiSanId: string | null
  draft: ContributionDraft
  step: ContributionStep
  image: File | null
  requestId: string
  onDraftChange: (updater: (prev: ContributionDraft) => ContributionDraft) => void
  onStepChange: (step: ContributionStep) => void
  onImageChange: (file: File | null) => void
  onCancelRetry: () => void
  onSubmitted: () => void
}

function PreviewLocalPhoto({ file }: { file: File }) {
  const imgRef = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (imgRef.current) imgRef.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img ref={imgRef} className="review-photo" alt={`Ảnh chuẩn bị gửi: ${file.name}`} />
}

export function ContributionWizard({
  targetDiSanId,
  draft,
  step,
  image,
  requestId,
  onDraftChange,
  onStepChange,
  onImageChange,
  onCancelRetry,
  onSubmitted,
}: Props) {
  const [heritageQuery, setHeritageQuery] = useState('')
  const [errors, setErrors] = useState<ContributionValidationErrors>({})
  const [uploaded, setUploaded] = useState<{ image: File; path: string }>()
  const action = useAction()

  const catalog = useResource<Catalog>(draft.type === 'DI_SAN_MOI' ? '/di-san/danh-muc' : null)
  const places = useResource<Page<Heritage>>(draft.type === 'BO_SUNG' ? '/di-san?kichThuoc=100' : null)
  const options = places.data?.muc ?? []
  const explicitTarget = draft.heritageId || targetDiSanId || ''
  const targetOutsideList = draft.type === 'BO_SUNG' && !!explicitTarget && !!places.data
    && !options.some(x => String(x.diSanId) === explicitTarget)
  const targetPlace = useResource<Page<Heritage>>(
    targetOutsideList ? '/di-san' + qs({ diSanId: explicitTarget, kichThuoc: 1 }) : null,
  )

  const choices = useMemo(
    () => [...(places.data?.muc ?? []), ...(targetPlace.data?.muc ?? [])],
    [places.data, targetPlace.data],
  )
  const filteredChoices = useMemo(
    () => filterHeritageChoices(choices, heritageQuery),
    [choices, heritageQuery],
  )
  const selectedPlace = choices.find(x => String(x.diSanId) === draft.heritageId)
  const selectedProvince = catalog.data?.tinhThanh.find(x => String(x.tinhThanhId) === draft.provinceId)
  const selectedKind = catalog.data?.loaiDiSan.find(x => String(x.loaiDiSanId) === draft.kindId)

  const imageError = validateImageFile(image)
  const step1Valid = !hasErrors(validateStep1(draft, !!selectedPlace))
  const step2Valid = !hasErrors(validateStep2(draft, imageError))
  const allErrors = validateAll(draft, !!selectedPlace, imageError)
  const allValid = !hasErrors(allErrors)

  function switchType(nextType: ContributionType) {
    if (action.busy || nextType === draft.type) return
    onDraftChange(prev => ({ ...prev, type: nextType }))
    setErrors({})
  }

  function clearFieldError(field: keyof ContributionValidationErrors) {
    setErrors(prev => (prev[field] ? { ...prev, [field]: undefined } : prev))
  }

  function goToStep(targetStep: ContributionStep) {
    if (targetStep === step) return
    if (targetStep < step) {
      setErrors({})
      onStepChange(targetStep)
      return
    }
    if (step === 1 || targetStep > 1) {
      const e1 = validateStep1(draft, !!selectedPlace)
      if (hasErrors(e1)) {
        setErrors(e1)
        onStepChange(1)
        return
      }
    }
    if (targetStep === 3) {
      const e2 = validateStep2(draft, imageError)
      if (hasErrors(e2)) {
        setErrors(e2)
        onStepChange(2)
        return
      }
    }
    setErrors({})
    onStepChange(targetStep)
  }

  function handleSelectFile(nextFile: File | null) {
    onImageChange(nextFile)
    setUploaded(undefined)
    clearFieldError('image')
  }

  async function submitContribution() {
    const check = validateAll(draft, !!selectedPlace, imageError)
    if (hasErrors(check)) {
      setErrors(check)
      if (hasErrors(validateStep1(draft, !!selectedPlace))) onStepChange(1)
      else onStepChange(2)
      return
    }

    await action.run(async () => {
      if (imageError) throw new Error(imageError)
      if (draft.type === 'BO_SUNG' && !selectedPlace) {
        throw new Error('Hãy chọn một di sản đang công khai.')
      }

      let photoPath: string | null = draft.existingPhotoPath
      if (image) {
        photoPath = uploaded?.image === image ? uploaded.path : await upload(image)
        setUploaded({ image, path: photoPath })
      }

      const payload = buildSubmissionPayload(draft, requestId, photoPath)
      await api('/dong-gop-di-san', 'POST', payload)
      setUploaded(undefined)
      setErrors({})
      setHeritageQuery('')
      onSubmitted()
    }, 'Đã gửi cho Ban văn hóa. Bạn có thể theo dõi quyết định ở mục Bài của tôi.')
  }

  const parsedLat = parseCoordinate(draft.lat, -90, 90)
  const parsedLng = parseCoordinate(draft.lng, -180, 180)
  const hasAnyPhoto = (!!image && !imageError) || (!image && !!draft.existingPhotoPath)

  return (
    <section className="ct-panel" id="bieu-mau-dong-gop" aria-labelledby="ct-wizard-heading">
      <div className="ct-panel-head">
        <div>
          <span className="ct-eyebrow"><span /> QUY TRÌNH 3 BƯỚC</span>
          <h2 id="ct-wizard-heading">
            <CirclePlus size={22} />
            {draft.retryingFromId ? `Tạo bản gửi lại từ #${draft.retryingFromId}` : 'Gửi đóng góp mới'}
          </h2>
        </div>
        {(draft.title || draft.description || draft.address || image || draft.retryingFromId) && (
          <button
            type="button"
            className="button quiet ct-btn-compact"
            disabled={action.busy}
            onClick={() => {
              onCancelRetry()
              setUploaded(undefined)
              setErrors({})
              setHeritageQuery('')
            }}
          >
            <RotateCcw size={14} /> Làm mới biểu mẫu
          </button>
        )}
      </div>

      {draft.retryingFromId && (
        <div className="ct-retry-banner" role="status">
          <div>
            <strong>Đang tạo bản đóng góp mới từ bài bị từ chối #{draft.retryingFromId}</strong>
            <p>
              {draft.retryingReason
                ? `Lý do trước đó: “${draft.retryingReason}”. Hãy điều chỉnh thông tin và gửi lại như một hồ sơ mới.`
                : 'Thông tin cũ đã được điền sẵn với mã yêu cầu mới để bạn chỉnh sửa và gửi lại.'}
            </p>
          </div>
          <button type="button" className="button quiet ct-btn-compact" onClick={onCancelRetry} aria-label="Hủy tạo bản gửi lại">
            <X size={15} />
          </button>
        </div>
      )}

      {targetDiSanId && !draft.retryingFromId && (
        <div className="ct-context-banner" role="status">
          <BookPlus size={18} />
          <span>
            {selectedPlace
              ? <>Bạn đang bổ sung tư liệu trực tiếp cho di sản <strong>{selectedPlace.ten}</strong>.</>
              : <>Liên kết gắn sẵn mã di sản <strong>#{targetDiSanId}</strong> — bạn vẫn có thể đổi loại đóng góp bất cứ lúc nào.</>}
          </span>
        </div>
      )}

      <ol className="ct-stepper" aria-label="Các bước gửi đóng góp">
        {steps.map(item => {
          const isActive = step === item.num
          const isDone = (item.num === 1 && step > 1 && step1Valid)
            || (item.num === 2 && step > 2 && step2Valid)
          return (
            <li key={item.num}>
              <button
                type="button"
                className={`ct-step-btn${isActive ? ' is-active' : ''}${isDone ? ' is-done' : ''}`}
                aria-current={isActive ? 'step' : undefined}
                disabled={action.busy}
                onClick={() => goToStep(item.num)}
              >
                <span className="ct-step-num" aria-hidden="true">
                  {isDone ? <Check size={14} strokeWidth={2.5} /> : item.num}
                </span>
                <span className="ct-step-copy">
                  <strong>{item.title}</strong>
                  <small>{item.subtitle}</small>
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      <div className="ct-step-body">
        {step === 1 && (
          <>
            <div role="radiogroup" aria-label="Chọn loại đóng góp" className="ct-type-grid">
              <button
                type="button"
                role="radio"
                aria-checked={draft.type === 'DI_SAN_MOI'}
                disabled={action.busy}
                className={`ct-type-card${draft.type === 'DI_SAN_MOI' ? ' is-selected' : ''}`}
                onClick={() => switchType('DI_SAN_MOI')}
              >
                <div className="ct-type-head">
                  <span className="ct-type-icon"><Landmark size={19} /></span>
                  <span className="ct-type-badge">Hồ sơ mới</span>
                </div>
                <strong>Đề xuất di sản mới</strong>
                <span>Giới thiệu địa danh, di tích hoặc làng nghề chưa có trên bản đồ di sản.</span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={draft.type === 'BO_SUNG'}
                disabled={action.busy}
                className={`ct-type-card${draft.type === 'BO_SUNG' ? ' is-selected' : ''}`}
                onClick={() => switchType('BO_SUNG')}
              >
                <div className="ct-type-head">
                  <span className="ct-type-icon"><BookPlus size={19} /></span>
                  <span className="ct-type-badge">Tư liệu bổ sung</span>
                </div>
                <strong>Bổ sung di sản đã có</strong>
                <span>Góp thêm câu chuyện, nguồn tư liệu lịch sử hoặc ảnh vào hồ sơ đang công khai.</span>
              </button>
            </div>

            {draft.type === 'BO_SUNG' && (
              <>
                <LoadState {...places} retry={places.reload} />
                <LoadState {...targetPlace} retry={targetPlace.reload} />
                <label>
                  Tìm nhanh di sản
                  <div className="ct-search-wrap">
                    <Search size={16} aria-hidden="true" />
                    <input
                      type="search"
                      value={heritageQuery}
                      disabled={action.busy}
                      placeholder="Nhập tên di sản, tỉnh thành hoặc địa chỉ…"
                      onChange={e => setHeritageQuery(e.target.value)}
                    />
                  </div>
                </label>
                <label>
                  Di sản nhận tư liệu *
                  <select
                    value={selectedPlace ? draft.heritageId : ''}
                    disabled={action.busy}
                    onChange={e => {
                      onDraftChange(prev => ({ ...prev, heritageId: e.target.value }))
                      clearFieldError('heritageId')
                    }}
                  >
                    <option value="">Chọn di sản ({filteredChoices.length} kết quả)</option>
                    {selectedPlace && !filteredChoices.some(x => x.diSanId === selectedPlace.diSanId) && (
                      <option value={selectedPlace.diSanId}>
                        {selectedPlace.ten} — {selectedPlace.tinhThanh}
                      </option>
                    )}
                    {filteredChoices.map(x => (
                      <option key={x.diSanId} value={x.diSanId}>
                        {x.ten} — {x.tinhThanh}
                      </option>
                    ))}
                  </select>
                  {errors.heritageId && <span className="ct-field-error"><AlertCircle size={14} />{errors.heritageId}</span>}
                </label>

                {targetOutsideList && targetPlace.data?.tong === 0 && (
                  <Feedback error="Di sản trong liên kết không còn công khai. Hãy chọn một địa điểm khác trong danh sách." />
                )}

                {selectedPlace && (
                  <div className="ct-selected-place">
                    <span className="ct-eyebrow"><span /> HỒ SƠ GỐC ĐANG CHỌN</span>
                    <strong>{selectedPlace.ten}</strong>
                    <p>{selectedPlace.diaChi} · {selectedPlace.tinhThanh} · {selectedPlace.loaiDiSan}</p>
                    <Link className="text-link" to={placePath(selectedPlace.slug)} target="_blank" rel="noreferrer">
                      Đối chiếu hồ sơ gốc (mở tab mới) <ExternalLink size={14} />
                    </Link>
                  </div>
                )}
              </>
            )}

            {draft.type === 'DI_SAN_MOI' && (
              <>
                <LoadState {...catalog} retry={catalog.reload} />
                <div className="form-grid">
                  <label>
                    Tỉnh, thành phố *
                    <select
                      value={draft.provinceId}
                      disabled={action.busy}
                      onChange={e => {
                        onDraftChange(prev => ({ ...prev, provinceId: e.target.value }))
                        clearFieldError('provinceId')
                      }}
                    >
                      <option value="">Chọn tỉnh, thành</option>
                      {catalog.data?.tinhThanh.map(x => (
                        <option key={x.tinhThanhId} value={x.tinhThanhId}>{x.ten}</option>
                      ))}
                    </select>
                    {errors.provinceId && <span className="ct-field-error"><AlertCircle size={14} />{errors.provinceId}</span>}
                  </label>

                  <label>
                    Loại hình di sản *
                    <select
                      value={draft.kindId}
                      disabled={action.busy}
                      onChange={e => {
                        onDraftChange(prev => ({ ...prev, kindId: e.target.value }))
                        clearFieldError('kindId')
                      }}
                    >
                      <option value="">Chọn loại di sản</option>
                      {catalog.data?.loaiDiSan.map(x => (
                        <option key={x.loaiDiSanId} value={x.loaiDiSanId}>{x.ten}</option>
                      ))}
                    </select>
                    {errors.kindId && <span className="ct-field-error"><AlertCircle size={14} />{errors.kindId}</span>}
                  </label>
                </div>
              </>
            )}

            <label>
              <span className="ct-label-row">
                <span>{draft.type === 'DI_SAN_MOI' ? 'Tên di sản *' : 'Tiêu đề tư liệu *'}</span>
                <span className={`ct-counter${draft.title.length > MAX_TITLE_LENGTH - 20 ? ' is-warn' : ''}`}>
                  {draft.title.length}/{MAX_TITLE_LENGTH}
                </span>
              </span>
              <input
                value={draft.title}
                maxLength={MAX_TITLE_LENGTH}
                disabled={action.busy}
                placeholder={draft.type === 'DI_SAN_MOI' ? 'Ví dụ: Đình làng Kim Bồng' : 'Ví dụ: Ghi chép về kiến trúc mái ngói âm dương'}
                onChange={e => {
                  onDraftChange(prev => ({ ...prev, title: e.target.value }))
                  clearFieldError('title')
                }}
              />
              {errors.title && <span className="ct-field-error"><AlertCircle size={14} />{errors.title}</span>}
            </label>

            <label>
              <span className="ct-label-row">
                <span>Nội dung chi tiết *</span>
                <span className={`ct-counter${draft.description.length > MAX_DESCRIPTION_LENGTH - 120 ? ' is-warn' : ''}`}>
                  {draft.description.length}/{MAX_DESCRIPTION_LENGTH}
                </span>
              </span>
              <textarea
                value={draft.description}
                maxLength={MAX_DESCRIPTION_LENGTH}
                rows={6}
                disabled={action.busy}
                placeholder={draft.type === 'DI_SAN_MOI'
                  ? 'Mô tả giá trị lịch sử, kiến trúc, văn hóa và trải nghiệm nổi bật của di sản…'
                  : 'Chia sẻ thông tin bổ sung, mốc thời gian, câu chuyện địa phương hoặc bối cảnh của tư liệu…'}
                onChange={e => {
                  onDraftChange(prev => ({ ...prev, description: e.target.value }))
                  clearFieldError('description')
                }}
              />
              {errors.description && <span className="ct-field-error"><AlertCircle size={14} />{errors.description}</span>}
            </label>
          </>
        )}

        {step === 2 && (
          <>
            {draft.type === 'DI_SAN_MOI' ? (
              <>
                <label>
                  <span className="ct-label-row">
                    <span>Địa chỉ cụ thể *</span>
                    <span className="ct-counter">{draft.address.length}/{MAX_ADDRESS_LENGTH}</span>
                  </span>
                  <input
                    value={draft.address}
                    maxLength={MAX_ADDRESS_LENGTH}
                    disabled={action.busy}
                    placeholder="Số nhà, thôn/phường, quận/huyện, tỉnh/thành…"
                    onChange={e => {
                      onDraftChange(prev => ({ ...prev, address: e.target.value }))
                      clearFieldError('address')
                    }}
                  />
                  {errors.address && <span className="ct-field-error"><AlertCircle size={14} />{errors.address}</span>}
                </label>

                <ContributionMapPicker
                  lat={draft.lat}
                  lng={draft.lng}
                  disabled={action.busy}
                  onChange={(nextLat, nextLng) => {
                    onDraftChange(prev => ({ ...prev, lat: nextLat, lng: nextLng }))
                    clearFieldError('lat')
                    clearFieldError('lng')
                  }}
                />

                <div className="form-grid">
                  <label>
                    Vĩ độ (-90 đến 90) *
                    <input
                      type="number"
                      min={-90}
                      max={90}
                      step="any"
                      disabled={action.busy}
                      value={draft.lat}
                      placeholder="15.877250"
                      onChange={e => {
                        onDraftChange(prev => ({ ...prev, lat: e.target.value }))
                        clearFieldError('lat')
                      }}
                    />
                    {errors.lat && <span className="ct-field-error"><AlertCircle size={14} />{errors.lat}</span>}
                  </label>
                  <label>
                    Kinh độ (-180 đến 180) *
                    <input
                      type="number"
                      min={-180}
                      max={180}
                      step="any"
                      disabled={action.busy}
                      value={draft.lng}
                      placeholder="108.328040"
                      onChange={e => {
                        onDraftChange(prev => ({ ...prev, lng: e.target.value }))
                        clearFieldError('lng')
                      }}
                    />
                    {errors.lng && <span className="ct-field-error"><AlertCircle size={14} />{errors.lng}</span>}
                  </label>
                </div>
              </>
            ) : (
              selectedPlace && (
                <div className="ct-selected-place">
                  <span className="ct-eyebrow"><span /> VỊ TRÍ LẤY TỪ HỒ SƠ GỐC</span>
                  <strong>{selectedPlace.ten}</strong>
                  <p><MapPin size={14} /> {selectedPlace.diaChi} · {selectedPlace.tinhThanh}</p>
                  <ContributionMapPicker
                    lat={String(selectedPlace.viDo)}
                    lng={String(selectedPlace.kinhDo)}
                    label={selectedPlace.ten}
                    readonly
                  />
                </div>
              )
            )}

            <label>
              <span className="ct-field-label"><Link2 size={15} /> Nguồn tham khảo (tùy chọn)</span>
              <input
                type="url"
                value={draft.urlNguon}
                maxLength={MAX_URL_LENGTH}
                disabled={action.busy}
                placeholder="https://…"
                onChange={e => {
                  onDraftChange(prev => ({ ...prev, urlNguon: e.target.value }))
                  clearFieldError('urlNguon')
                }}
              />
              <small>Dẫn nguồn bài nghiên cứu, cổng thông tin di sản hoặc báo chí uy tín (http:// hoặc https://).</small>
              {errors.urlNguon && <span className="ct-field-error"><AlertCircle size={14} />{errors.urlNguon}</span>}
            </label>

            <ContributionPhotoDropzone
              file={image}
              existingPhotoPath={draft.existingPhotoPath}
              error={imageError ?? errors.image}
              disabled={action.busy}
              onSelectFile={handleSelectFile}
              onClearExisting={() => onDraftChange(prev => ({ ...prev, existingPhotoPath: null }))}
            />
          </>
        )}

        {step === 3 && (
          <>
            <div className="ct-preview-card">
              <div className="ct-preview-banner">
                <span className="ct-eyebrow">
                  <span /> {draft.type === 'DI_SAN_MOI' ? 'BẢN XEM TRƯỚC · ĐỀ XUẤT DI SẢN MỚI' : 'BẢN XEM TRƯỚC · BỔ SUNG TƯ LIỆU'}
                </span>
                <span className="badge">Chờ gửi kiểm duyệt</span>
              </div>

              <div className="ct-preview-section">
                <div className="ct-preview-section-head">
                  <span className="ct-eyebrow">THÔNG TIN CHÍNH</span>
                  <button type="button" className="text-link" disabled={action.busy} onClick={() => onStepChange(1)}>
                    <Pencil size={13} /> Sửa bước 1
                  </button>
                </div>
                <h3>{draft.title.trim() || 'Chưa nhập tiêu đề'}</h3>
                <p className="prose">{draft.description.trim() || 'Chưa nhập nội dung'}</p>

                <div className="ct-preview-grid">
                  {draft.type === 'DI_SAN_MOI' ? (
                    <>
                      <div className="ct-preview-meta-item">
                        <small>Tỉnh, thành</small>
                        <strong>{selectedProvince?.ten ?? 'Chưa chọn'}</strong>
                      </div>
                      <div className="ct-preview-meta-item">
                        <small>Loại hình di sản</small>
                        <strong>{selectedKind?.ten ?? 'Chưa chọn'}</strong>
                      </div>
                    </>
                  ) : (
                    <div className="ct-preview-meta-item">
                      <small>Di sản nhận tư liệu</small>
                      <strong>{selectedPlace ? `${selectedPlace.ten} (${selectedPlace.tinhThanh})` : 'Chưa chọn'}</strong>
                    </div>
                  )}
                </div>
              </div>

              <div className="ct-preview-section">
                <div className="ct-preview-section-head">
                  <span className="ct-eyebrow">VỊ TRÍ, NGUỒN & HÌNH ẢNH</span>
                  <button type="button" className="text-link" disabled={action.busy} onClick={() => onStepChange(2)}>
                    <Pencil size={13} /> Sửa bước 2
                  </button>
                </div>

                {draft.type === 'DI_SAN_MOI' ? (
                  <>
                    <div className="ct-preview-grid">
                      <div className="ct-preview-meta-item">
                        <small>Địa chỉ</small>
                        <strong>{draft.address.trim() || 'Chưa nhập'}</strong>
                      </div>
                      <div className="ct-preview-meta-item">
                        <small>Tọa độ GPS</small>
                        <strong>
                          {parsedLat !== undefined && parsedLng !== undefined
                            ? `${parsedLat.toFixed(6)}, ${parsedLng.toFixed(6)}`
                            : 'Chưa hợp lệ'}
                        </strong>
                      </div>
                    </div>
                    {parsedLat !== undefined && parsedLng !== undefined && (
                      <div style={{ marginTop: 12 }}>
                        <ContributionMapPicker lat={draft.lat} lng={draft.lng} label={draft.title.trim()} readonly />
                      </div>
                    )}
                  </>
                ) : (
                  <p style={{ margin: '0 0 8px', fontSize: '.84rem' }}>
                    Vị trí được đối chiếu theo hồ sơ gốc{selectedPlace ? `: ${selectedPlace.diaChi}` : ''}.
                  </p>
                )}

                <div className="ct-preview-grid" style={{ marginTop: 10 }}>
                  <div className="ct-preview-meta-item">
                    <small>Nguồn tham khảo</small>
                    <strong>
                      {draft.urlNguon.trim() ? (
                        <a className="text-link" href={draft.urlNguon.trim()} target="_blank" rel="noreferrer">
                          {draft.urlNguon.trim()}
                        </a>
                      ) : 'Không đính kèm'}
                    </strong>
                  </div>
                  <div className="ct-preview-meta-item">
                    <small>Ảnh tư liệu</small>
                    <strong>
                      {image && !imageError
                        ? `${image.name} (ảnh mới)`
                        : draft.existingPhotoPath
                          ? 'Giữ ảnh từ bài gửi trước'
                          : 'Không đính kèm'}
                    </strong>
                  </div>
                </div>

                {hasAnyPhoto && (
                  <div style={{ marginTop: 12 }}>
                    {image && !imageError
                      ? <PreviewLocalPhoto file={image} />
                      : draft.existingPhotoPath && <ProtectedPhoto path={draft.existingPhotoPath} alt="Ảnh giữ lại từ bài gửi trước" />}
                  </div>
                )}
              </div>
            </div>

            <div className="ct-checklist" aria-label="Tình trạng hoàn thiện hồ sơ">
              <div className={`ct-checklist-item${step1Valid ? '' : ' is-missing'}`}>
                {step1Valid ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>{step1Valid ? 'Bước 1 đầy đủ loại đóng góp, tiêu đề và nội dung.' : 'Bước 1 còn thiếu thông tin bắt buộc.'}</span>
              </div>
              <div className={`ct-checklist-item${step2Valid ? '' : ' is-missing'}`}>
                {step2Valid ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>
                  {step2Valid
                    ? (draft.type === 'DI_SAN_MOI' ? 'Bước 2 đầy đủ địa chỉ, tọa độ và tệp hợp lệ.' : 'Bước 2 hợp lệ về nguồn tham khảo và ảnh đính kèm.')
                    : 'Bước 2 có trường chưa hợp lệ.'}
                </span>
              </div>
              <div className="ct-checklist-item">
                <Camera size={16} />
                <span>Nội dung và ảnh chỉ được công bố công khai sau khi Ban văn hóa kiểm duyệt.</span>
              </div>
            </div>

            {!allValid && (
              <Feedback error={Object.values(allErrors).find(Boolean)} />
            )}
          </>
        )}

        <div className="ct-wizard-nav">
          <div>
            {step > 1 && (
              <button
                type="button"
                className="button outline"
                disabled={action.busy}
                onClick={() => goToStep((step - 1) as ContributionStep)}
              >
                <ArrowLeft size={16} /> Quay lại bước {step - 1}
              </button>
            )}
          </div>

          <div className="inline">
            {step < 3 ? (
              <button
                type="button"
                className="button primary"
                disabled={action.busy}
                onClick={() => goToStep((step + 1) as ContributionStep)}
              >
                Tiếp tục bước {step + 1} <ArrowRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                className="button primary"
                disabled={action.busy || !allValid}
                onClick={() => void submitContribution()}
              >
                <CirclePlus size={17} />
                {action.busy ? 'Đang gửi kiểm duyệt…' : 'Gửi kiểm duyệt'}
              </button>
            )}
          </div>
        </div>

        <Feedback error={action.error} message={action.message} />
      </div>
    </section>
  )
}
