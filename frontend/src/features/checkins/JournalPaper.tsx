import { useEffect, useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { Cover, ProtectedPhoto } from '../../shared/ui'
import { hasPrivatePhoto } from './checkin-types'
import type { TripStop } from './trip-context'

export function JournalLandscape({ path, stops }: { path?: string; stops: TripStop[] }) {
  const custom = hasPrivatePhoto(path)
  const gate = stops.find(s => s.slug === 'dai-noi-hue')
  const site = gate ?? stops.find(s => s.anhBiaPath || s.diSanId)
  return <div className="jr-landscape" aria-hidden="true">
    {custom && !path.startsWith('/images/') ? <ProtectedPhoto path={path} alt="" />
      : custom || site ? <Cover slug={site?.slug ?? ''} alt="" path={custom ? path : gate ? '/images/di-san/ngo-mon.webp' : site?.anhBiaPath ?? undefined} />
      : <img src="/images/di-san/my-son-bcd.webp" alt="" />}
    <svg className="jr-postmark" viewBox="0 0 185 108" fill="none" stroke="currentColor" strokeWidth="1.7">
      <circle cx="133" cy="54" r="49" /><circle cx="133" cy="54" r="45" strokeDasharray="2 3" /><circle cx="133" cy="54" r="30" />
      <path id="jr-ring" stroke="none" d="M133 54m-34 0a34 34 0 1 1 68 0a34 34 0 1 1-68 0" />
      <text fill="currentColor" stroke="none" fontSize="10" letterSpacing="1.5" fontWeight="600"><textPath href="#jr-ring" startOffset="25%" textAnchor="middle">VIỆT NAM</textPath><textPath href="#jr-ring" startOffset="75%" textAnchor="middle">DI SẢN</textPath></text>
      <path d="M133 30v5m0 38v5m-24-24h5m38 0h5M118 70l10-21 20-11-10 21zM128 49l10 10m-20 11 15-16" />
      <path d="M3 37c36 26 54-20 92 0M3 46c36 26 54-20 92 0M3 55c36 26 54-20 92 0M3 64c36 26 54-20 92 0" />
    </svg>
  </div>
}

function PhotoPreview({ file, remove }: { file: File; remove: () => void }) {
  const preview = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const src = URL.createObjectURL(file)
    if (preview.current) preview.current.src = src
    return () => URL.revokeObjectURL(src)
  }, [file])
  return <div className="jr-preview">
    <img ref={preview} alt={file.name} />
    <button type="button" aria-label={`Bỏ ảnh ${file.name}`} onClick={remove}><X size={16} /></button>
  </div>
}

export function JourneyPhotos({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const [error, setError] = useState('')
  return <>
    {!!files.length && <div className="jr-previews">{files.map(file => <PhotoPreview
      key={`${file.name}-${file.size}-${file.lastModified}`} file={file}
      remove={() => { setError(''); onChange(files.filter(item => item !== file)) }} />)}</div>}
    {error && <small className="jr-photo-error" role="alert">{error}</small>}
    <label className="jr-choose">
      <ImagePlus size={19} /> Thêm ảnh hành trình{files.length > 0 && ` (${files.length}/10)`}
      <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={e => {
        const additions = Array.from(e.target.files ?? [])
        e.target.value = ''
        const next = [...files]
        for (const file of additions) {
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 32 * 1024 * 1024) {
            setError('Chọn ảnh JPG, PNG hoặc WebP, tối đa 32 MB mỗi ảnh.')
            return
          }
          if (!next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) next.push(file)
        }
        if (next.length > 10) { setError('Bạn có thể thêm tối đa 10 ảnh mỗi lần lưu.'); return }
        setError(''); onChange(next)
      }} />
    </label>
  </>
}

export function EmptyJournalArt() {
  return <svg className="jr-art" viewBox="0 0 232 126" fill="none" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="114" cy="108" rx="88" ry="7" fill="#f1e2cb" />
    <path d="M34 79C12 38 72 17 115 25S218 43 196 87c-25 33-135 29-162-8" fill="#f7ecd6" />
    <g fill="#bd9150"><path d="M41 39q10-1 10-13 0 12 10 13-10 1-10 12 0-11-10-12M186 32q6-1 7-10 0 9 7 10-7 0-7 8-1-8-7-8M95 16q6 0 6-8 0 8 6 8-6 0-6 7 0-7-6-7"/><circle cx="70" cy="22" r="2"/><circle cx="28" cy="59" r="2"/><circle cx="211" cy="64" r="2"/></g>
    <g stroke="#95844a" strokeWidth="1.3"><path d="M57 96Q38 86 34 63m134 27q26-9 33-37"/><path d="M42 84q-15-1-19-12 16 1 19 12M39 76q-1-13 8-18 1 9-8 18M187 78q4-12 21-12-5 11-21 12M194 69q-2-9 2-19 7 8-2 19" fill="#a8ad75"/></g>
    <g stroke="#80452f" strokeWidth="1.6">
      <path d="M55 52L37 98q-1 5 5 5l64 4q9 8 17 0l65-4q6-1 4-6l-19-45z" fill="#972e38" />
      <path d="M54 48L42 96l71 9 74-8-15-49-58 9z" fill="#e7c698" />
      <path d="M114 102Q90 87 44 93l15-53q30-11 55 8 25-19 56-8l15 53q-40-6-71 9Z" fill="#fffaf0" />
      <path d="M114 48v54M110 50l-1 46m9-45 1 45" stroke="#cc9c64" />
      <path d="M78 89l-4 25 7-4 5 6 3-26" fill="#b44045" />
    </g>
    <path d="M67 50q17-4 34 5M65 58q17-4 35 5m-37 3q19-4 36 5m-38 3q16-3 27 1m38-19q14-9 32-5m-31 13q17-9 34-5m-33 13q16-9 35-5m-35 13q13-7 22-6" stroke="#d4b487" strokeWidth="1.7" />
    <g transform="translate(137 86) rotate(32)" stroke="#66332c" strokeWidth="1.5"><path d="M-5-14v-58q5-7 10 0v58L0 0Z" fill="#9e2935"/><path d="M-5-60H5v4H-5zM-5-14H5L0 0z" fill="#f6ca7e"/><path d="M2-68h6v19M-2-52v32" stroke="#efc276"/></g>
  </svg>
}
