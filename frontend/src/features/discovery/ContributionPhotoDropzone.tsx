import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { Camera, ImagePlus, RefreshCw, Trash2, UploadCloud } from 'lucide-react'
import { Feedback, ProtectedPhoto } from '../../shared/ui'
import { formatFileSize } from './contributionModel'

type Props = {
  file: File | null
  existingPhotoPath: string | null
  error?: string
  disabled?: boolean
  onSelectFile: (file: File | null) => void
  onClearExisting: () => void
}

export function ContributionPhotoDropzone({
  file,
  existingPhotoPath,
  error,
  disabled = false,
  onSelectFile,
  onClearExisting,
}: Props) {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [dimensions, setDimensions] = useState<{ file: File; w: number; h: number }>()

  const previewUrl = useMemo(() => {
    if (!file || error) return undefined
    return URL.createObjectURL(file)
  }, [file, error])

  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const activeDimensions = file && dimensions?.file === file ? dimensions : undefined

  function handleIncoming(files: FileList | null) {
    if (disabled || !files || files.length === 0) return
    onSelectFile(files[0] ?? null)
  }

  function onDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    if (!disabled) setDragging(true)
  }

  function onDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragging(false)
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    if (disabled) return
    handleIncoming(e.dataTransfer.files)
  }

  function openPicker() {
    if (!disabled) inputRef.current?.click()
  }

  return (
    <div className="ct-photo-field">
      <div className="ct-field-head">
        <span className="ct-field-label"><Camera size={16} /> Ảnh tư liệu (tùy chọn)</span>
        <small>JPEG, PNG hoặc WebP · tối đa 32 MiB · chỉ gửi ảnh bạn có quyền công bố.</small>
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        className="ct-sr-only"
        disabled={disabled}
        accept="image/jpeg,image/png,image/webp"
        onChange={e => {
          handleIncoming(e.target.files)
          e.target.value = ''
        }}
      />

      {!file && !existingPhotoPath && (
        <div
          className={`ct-dropzone${dragging ? ' is-dragging' : ''}${disabled ? ' is-disabled' : ''}`}
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          aria-label="Kéo thả ảnh tư liệu vào đây hoặc nhấn để chọn tệp từ thiết bị"
          onClick={openPicker}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              openPicker()
            }
          }}
          onDragEnter={onDragOver}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <span className="ct-dropzone-icon" aria-hidden="true">
            {dragging ? <UploadCloud size={26} strokeWidth={1.5} /> : <ImagePlus size={26} strokeWidth={1.5} />}
          </span>
          <strong>{dragging ? 'Thả ảnh vào đây để đính kèm' : 'Kéo & thả ảnh vào đây, hoặc nhấn để chọn ảnh'}</strong>
          <span>Hỗ trợ ảnh chụp thực tế rõ nét (JPEG, PNG, WebP · ≤ 32 MiB)</span>
        </div>
      )}

      {file && !error && previewUrl && (
        <figure
          className={`ct-photo-preview${dragging ? ' is-dragging' : ''}`}
          onDragEnter={onDragOver}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <div className="ct-photo-frame">
            <img
              src={previewUrl}
              alt={`Xem trước ảnh: ${file.name}`}
              onLoad={e => setDimensions({ file, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            />
          </div>
          <figcaption className="ct-photo-meta">
            <div className="ct-photo-info">
              <strong>{file.name}</strong>
              <small>
                {formatFileSize(file.size)}
                {activeDimensions ? ` · ${activeDimensions.w} × ${activeDimensions.h} px` : ''}
                {' · '}Kéo ảnh khác vào để thay nhanh
              </small>
            </div>
            <div className="ct-photo-actions">
              <button type="button" className="button outline ct-btn-compact" disabled={disabled} onClick={openPicker}>
                <RefreshCw size={14} /> Đổi ảnh
              </button>
              <button
                type="button"
                className="button quiet ct-btn-compact"
                disabled={disabled}
                onClick={() => onSelectFile(null)}
              >
                <Trash2 size={14} /> Gỡ ảnh
              </button>
            </div>
          </figcaption>
        </figure>
      )}

      {file && error && (
        <div className="ct-photo-invalid">
          <Feedback error={error} />
          <div className="inline">
            <button type="button" className="button outline ct-btn-compact" disabled={disabled} onClick={openPicker}>
              <RefreshCw size={14} /> Chọn ảnh khác
            </button>
            <button type="button" className="button quiet ct-btn-compact" disabled={disabled} onClick={() => onSelectFile(null)}>
              Bỏ chọn
            </button>
          </div>
        </div>
      )}

      {!file && existingPhotoPath && (
        <figure
          className={`ct-photo-preview${dragging ? ' is-dragging' : ''}`}
          onDragEnter={onDragOver}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <div className="ct-photo-frame ct-photo-frame-protected">
            <ProtectedPhoto path={existingPhotoPath} alt="Ảnh tư liệu giữ lại từ bài gửi trước" />
          </div>
          <figcaption className="ct-photo-meta">
            <div className="ct-photo-info">
              <strong>Ảnh giữ lại từ bài gửi trước</strong>
              <small>Bạn có thể giữ ảnh này cho bản gửi mới, kéo thả ảnh mới để thay, hoặc gỡ bỏ.</small>
            </div>
            <div className="ct-photo-actions">
              <button type="button" className="button outline ct-btn-compact" disabled={disabled} onClick={openPicker}>
                <RefreshCw size={14} /> Thay ảnh mới
              </button>
              <button type="button" className="button quiet ct-btn-compact" disabled={disabled} onClick={onClearExisting}>
                <Trash2 size={14} /> Gỡ ảnh
              </button>
            </div>
          </figcaption>
        </figure>
      )}
    </div>
  )
}
