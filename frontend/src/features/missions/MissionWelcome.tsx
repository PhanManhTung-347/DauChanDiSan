import { useId, useLayoutEffect, useRef } from 'react'
import { ArrowRight, BookOpen, Compass, MapPin, X } from 'lucide-react'
import './mission-welcome.css'

const missionTypes = [
  { icon: Compass, title: 'Chọn thử thách', detail: 'Lọc theo sở thích hoặc xem gợi ý theo hành trình. Đọc mục tiêu và phần thưởng trên từng thẻ.' },
  { icon: MapPin, title: 'Check-in và khám phá', detail: 'Check-in bằng GPS để ghi dấu di sản và tỉnh thành. Với trải nghiệm, đối tác cần xác nhận bạn đã tham gia.' },
  { icon: BookOpen, title: 'Học và chia sẻ', detail: 'Làm bài kiểm tra sau khi đọc, viết nhật ký gắn với check-in GPS hoặc gửi đóng góp để được xét duyệt.' },
]

export function MissionWelcome({ onDismiss }: { onDismiss: (continueToList: boolean) => void }) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const continueRef = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    dialog.showModal()
    const root = document.documentElement
    const alreadyLocked = root.classList.contains('mw-scroll-locked')
    root.classList.add('mw-scroll-locked')
    return () => {
      dialog.close()
      if (!alreadyLocked) root.classList.remove('mw-scroll-locked')
    }
  }, [])

  return (
    <dialog className="mw-dialog" ref={dialogRef} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onDismiss(false) }}
      onKeyDown={event => {
        // showModal makes the page inert. Wrap at the ends as well so Tab stays in the card.
        if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
        if (event.shiftKey && event.target === closeRef.current) {
          event.preventDefault()
          continueRef.current?.focus()
        } else if (!event.shiftKey && event.target === continueRef.current) {
          event.preventDefault()
          closeRef.current?.focus()
        }
      }}>
      <button className="mw-close" ref={closeRef} type="button" aria-label="Đóng lời chào" onClick={() => onDismiss(false)}>
        <X size={20} aria-hidden="true" />
      </button>
      <div className="mw-spread">
        <figure className="mw-photo">
          <img className="mw-photo-image" src="/images/di-san/hue.webp" alt="Cửa gỗ đỏ giữa những mảng tường khảm sành sứ ở Đại Nội." />
          <figcaption className="mw-caption">
            <span className="mw-plate">Ảnh tư liệu · 01</span>
            <span className="mw-place">Đại Nội, Huế</span>
            <a className="mw-credit" href="/images/nguon-anh.html" target="_blank" rel="noopener noreferrer" aria-label="Nguồn ảnh của David McKelvey (mở thẻ mới)">Ảnh: David McKelvey</a>
          </figcaption>
        </figure>
        <div className="mw-copy">
          <p className="mw-kicker">Cách tham gia thử thách</p>
          <h2 className="mw-title" id={titleId}>Mỗi khám phá, <em>một dấu ấn</em></h2>
          <dl className="mw-types">
            {missionTypes.map(({ icon: Icon, title, detail }) => (
              <div className="mw-type" key={title}>
                <dt><span className="mw-icon"><Icon size={18} strokeWidth={1.6} aria-hidden="true" /></span>{title}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
          <p className="mw-note">Đăng nhập để lưu tiến độ. Xem điểm và huy hiệu đã nhận trong Hộ chiếu di sản.</p>
          <button className="mw-continue" ref={continueRef} type="button" onClick={() => onDismiss(true)}>
            Tiếp tục khám phá <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </dialog>
  )
}
