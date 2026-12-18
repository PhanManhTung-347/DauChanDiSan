import { useId, useLayoutEffect, useRef } from 'react'
import { ArrowRight, Compass, MapPinCheck, Stamp, X } from 'lucide-react'

const steps = [
  {
    icon: Compass,
    title: 'Chọn điểm di sản',
    detail: 'Quét nhanh các di sản quanh vị trí hiện tại bằng GPS hoặc tra cứu theo tên.',
  },
  {
    icon: MapPinCheck,
    title: 'Xác thực vị trí & lưu kỷ niệm',
    detail: 'Kiểm tra khoảng cách trong bán kính cho phép, kèm ảnh kỷ niệm và ghi chú tùy chọn.',
  },
  {
    icon: Stamp,
    title: 'Đóng dấu hộ chiếu di sản',
    detail: 'Lưu dấu ấn vào album hành trình, bản đồ dấu chân và tự động cộng tiến độ nhiệm vụ.',
  },
]

export function CheckInWelcome({ onDismiss }: { onDismiss: (startNow: boolean) => void }) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const continueRef = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    dialog.showModal()
    const root = document.documentElement
    const alreadyLocked = root.classList.contains('ci-scroll-locked')
    root.classList.add('ci-scroll-locked')
    return () => {
      dialog.close()
      if (!alreadyLocked) root.classList.remove('ci-scroll-locked')
    }
  }, [])

  return (
    <dialog
      className="ci-welcome-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault()
        onDismiss(false)
      }}
      onKeyDown={event => {
        if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
        if (event.shiftKey && event.target === closeRef.current) {
          event.preventDefault()
          continueRef.current?.focus()
        } else if (!event.shiftKey && event.target === continueRef.current) {
          event.preventDefault()
          closeRef.current?.focus()
        }
      }}
    >
      <button
        className="ci-welcome-close"
        ref={closeRef}
        type="button"
        aria-label="Đóng hướng dẫn check-in"
        onClick={() => onDismiss(false)}
      >
        <X size={20} aria-hidden="true" />
      </button>
      <div className="ci-welcome-spread">
        <figure className="ci-welcome-photo">
          <img
            className="ci-welcome-image"
            src="/images/di-san/ngo-mon.webp"
            alt="Cổng Ngọ Môn uy nghi với mái ngói hoàng lưu ly tại Kinh thành Huế."
          />
          <figcaption className="ci-welcome-caption">
            <span className="ci-welcome-plate">Ảnh tư liệu · 01</span>
            <span className="ci-welcome-place">Ngọ Môn, Huế</span>
            <a
              className="ci-welcome-credit"
              href="/images/nguon-anh.html"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Nguồn ảnh của Lưu Ly (mở thẻ mới)"
            >
              Ảnh: Lưu Ly
            </a>
          </figcaption>
        </figure>
        <div className="ci-welcome-copy">
          <p className="ci-welcome-kicker">Hộ chiếu di sản</p>
          <h2 className="ci-welcome-title" id={titleId}>
            Mỗi điểm đến, <em>một dấu mộc</em>
          </h2>
          <dl className="ci-welcome-steps">
            {steps.map(({ icon: Icon, title, detail }) => (
              <div className="ci-welcome-step" key={title}>
                <dt>
                  <span className="ci-welcome-icon">
                    <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  {title}
                </dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
          <p className="ci-welcome-note">
            Tọa độ GPS chỉ dùng để xác thực bán kính check-in; ảnh chuyến đi và lịch sử được lưu riêng tư cho tài khoản của bạn.
          </p>
          <button
            className="ci-welcome-cta"
            ref={continueRef}
            type="button"
            onClick={() => onDismiss(true)}
          >
            Bắt đầu đóng dấu <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </dialog>
  )
}
