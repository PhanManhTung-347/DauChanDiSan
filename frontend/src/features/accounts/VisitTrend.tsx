import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { axisTicks, displayDay, type DayCount } from './adminOverviewData'
import './visit-trend.css'

const number = new Intl.NumberFormat('vi-VN')
const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 })
const HEIGHT = 206
const TOP = 39
const BOTTOM = 177
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Daily observations, not a smoothed or interpolated estimate. Comparison days share an offset, not a date. */
export function VisitTrend({ days, previous }: { days: DayCount[]; previous?: DayCount[] }) {
  const id = useId().replace(/:/g, '')
  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  const [hovered, setHovered] = useState<number | null>(null)
  const [focused, setFocused] = useState(false)
  const [selected, setSelected] = useState(0)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const element = plot.current
    if (!element) return
    const measure = () => {
      const next = element.getBoundingClientRect().width
      if (next > 0) setWidth(Math.round(next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [days.length])

  const comparison = previous !== undefined
  const prior = previous ?? []
  const length = Math.max(days.length, prior.length, 1)
  const peak = days.reduce((max, day) => Math.max(max, day.soLuong), 0)
  const peakIndex = days.findIndex(day => day.soLuong === peak)
  const peakTies = days.filter(day => day.soLuong === peak).length
  const maximum = prior.reduce((max, day) => Math.max(max, day.soLuong), peak)
  const ticks = axisTicks(maximum)
  const ceiling = ticks[ticks.length - 1] || 1
  const tickLabels = ticks.map(value => maximum >= 10_000 ? compact.format(value) : number.format(value))
  const left = Math.min(82, Math.max(31, Math.max(...tickLabels.map(label => label.length)) * 6 + 9))
  const right = Math.max(left + 1, width - 11)
  const x = (index: number) => length === 1 ? (left + right) / 2 : left + index * (right - left) / (length - 1)
  const y = (value: number) => BOTTOM - value / ceiling * (BOTTOM - TOP)
  const line = (rows: DayCount[]) => rows.map((day, index) => `${index ? 'L' : 'M'}${x(index)},${y(day.soLuong)}`).join(' ')
  const currentLine = line(days)
  const priorLine = line(prior)
  const xTickCount = Math.min(length, width < 380 ? 3 : width < 560 ? 4 : 6)
  const indices = Array.from(new Set(Array.from({ length: xTickCount }, (_, index) =>
    xTickCount === 1 ? 0 : Math.round(index * (length - 1) / (xTickCount - 1)))))
  const activeIndex = clamp(hovered ?? selected, 0, length - 1)
  const active = days[activeIndex]
  const activePrior = prior[activeIndex]
  const showTooltip = !dismissed && (hovered !== null || focused)
  const description = [
    `Ngày thứ ${activeIndex + 1} trong kỳ.`,
    active ? `Kỳ này, ${displayDay(active.ngay, true)}: ${number.format(active.soLuong)} lượt check-in.` : 'Kỳ này: không có số liệu cho ngày này.',
    comparison ? (activePrior ? `Kỳ trước, ${displayDay(activePrior.ngay, true)}: ${number.format(activePrior.soLuong)} lượt check-in.` : 'Kỳ trước: không có số liệu cho ngày này.') : '',
  ].join(' ')
  const peakText = peak > 0 && peakIndex >= 0
    ? `Đỉnh kỳ này: ${number.format(peak)} lượt ngày ${displayDay(days[peakIndex].ngay, true)}.${peakTies > 1 ? ` Có ${peakTies} ngày cùng đạt mức này; đánh dấu ngày đầu tiên.` : ''}`
    : 'Chưa ghi nhận lượt check-in trong kỳ này.'
  const comparisonText = !comparison ? 'Không hiển thị kỳ trước.' : !prior.length ? 'Chưa có số liệu kỳ trước.' : ''
  const badgeText = `ĐỈNH · ${peak >= 1_000_000 ? compact.format(peak) : number.format(peak)}`
  const badgeWidth = Math.min(right - left, Math.max(83, badgeText.length * 6 + 20))
  const badgeX = clamp(x(Math.max(0, peakIndex)) - badgeWidth / 2, left, right - badgeWidth)
  const tooltipWidth = Math.min(238, Math.max(0, width - 16))
  const tooltipX = clamp(x(activeIndex) < width / 2 ? x(activeIndex) + 15 : x(activeIndex) - tooltipWidth - 15, 8, Math.max(8, width - tooltipWidth - 8))

  function pointerIndex(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const position = (event.clientX - bounds.left) * width / (bounds.width || 1)
    return length === 1 ? 0 : clamp(Math.round((position - left) / (right - left) * (length - 1)), 0, length - 1)
  }

  function movePointer(event: PointerEvent<HTMLDivElement>) {
    const index = pointerIndex(event)
    if (event.pointerType === 'touch') {
      if (!focused) return
      setSelected(index)
    } else {
      setHovered(index)
      if (focused) setSelected(index)
    }
    setDismissed(false)
  }

  function moveKey(event: KeyboardEvent<HTMLDivElement>) {
    let next = activeIndex
    switch (event.key) {
      case 'ArrowRight': case 'ArrowUp': next++; break
      case 'ArrowLeft': case 'ArrowDown': next--; break
      case 'Home': next = 0; break
      case 'End': next = length - 1; break
      case 'PageUp': next += 7; break
      case 'PageDown': next -= 7; break
      case 'Escape':
        event.preventDefault()
        setDismissed(true)
        setHovered(null)
        return
      default: return
    }
    event.preventDefault()
    setSelected(clamp(next, 0, length - 1))
    setHovered(null)
    setDismissed(false)
  }

  return <figure className="analytics-trend" aria-label="Biểu đồ lượt check-in theo ngày">
    <figcaption className="analytics-trend__sr" id={`${id}-description`}>
      Đường liền và điểm tròn: kỳ này. {comparison && 'Đường nét đứt và điểm hình thoi: kỳ trước. Hai kỳ được ghép theo cùng số thứ tự ngày, không phải cùng ngày lịch.'} {peakText} {comparisonText}
      {' '}Số liệu là lượt check-in thực tế từng ngày. Bảng đầy đủ nằm trong mục bảng số liệu của phần báo cáo này.
    </figcaption>
    <span className="analytics-trend__sr" id={`${id}-instructions`}>
      Dùng phím mũi tên để xem từng ngày, Home hoặc End để đến đầu hoặc cuối kỳ. Page Up và Page Down di chuyển bảy ngày. Escape ẩn thông tin nổi. Có thể chạm hoặc rê chuột để xem số liệu.
    </span>
    {days.length === 0 ? <div className="analytics-trend__empty" role="status">Chưa có dữ liệu check-in theo ngày.</div> :
      <div className="analytics-trend__plot" ref={plot} role="slider" tabIndex={0}
        aria-label="Xem lượt check-in từng ngày" aria-orientation="horizontal"
        aria-valuemin={1} aria-valuemax={length} aria-valuenow={activeIndex + 1} aria-valuetext={description}
        aria-describedby={`${id}-description ${id}-instructions`}
        onFocus={() => { setFocused(true); setDismissed(false) }}
        onBlur={() => { setFocused(false); setHovered(null) }}
        onKeyDown={moveKey} onPointerMove={movePointer} onPointerLeave={() => setHovered(null)}
        onPointerDown={event => {
          setSelected(pointerIndex(event))
          setHovered(null)
          setDismissed(false)
          event.currentTarget.focus({ preventScroll: true })
        }}>
        <svg className="analytics-trend__svg" width="100%" height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--trend-cyan)" stopOpacity=".18" />
              <stop offset="100%" stopColor="var(--trend-cyan)" stopOpacity=".02" />
            </linearGradient>
          </defs>
          {ticks.map((tick, index) => <g key={tick}>
            <line className={`analytics-trend__grid${tick === 0 ? ' analytics-trend__baseline' : ''}`} x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
            <text className="analytics-trend__axis" x={left - 10} y={y(tick) + 3} textAnchor="end">{tickLabels[index]}</text>
          </g>)}
          {indices.map(index => <g key={index}>
            <line className="analytics-trend__x-tick" x1={x(index)} x2={x(index)} y1={BOTTOM + 4} y2={BOTTOM + 7} />
            <text className="analytics-trend__axis" x={x(index)} y={198} textAnchor={length === 1 ? 'middle' : index === 0 ? 'start' : index === length - 1 ? 'end' : 'middle'}>
              {days[index] ? displayDay(days[index].ngay) : `Ngày ${index + 1}`}
            </text>
          </g>)}
          {days.length > 1 && <path d={`${currentLine} L${x(days.length - 1)},${BOTTOM} L${x(0)},${BOTTOM} Z`} fill={`url(#${id}-fill)`} />}
          {days.length > 1 && <path className="analytics-trend__current" d={currentLine} />}
          {days.length <= 14 && days.map((day, index) => <circle className="analytics-trend__point" key={`${index}:${day.ngay}`} cx={x(index)} cy={y(day.soLuong)} r={days.length === 1 ? 4 : 2.5} />)}
          {/* Draw comparison on top so its dash pattern remains visible even when both series are zero. */}
          {prior.length > 1 && <path className="analytics-trend__previous" d={priorLine} />}
          {prior.length === 1 && <path className="analytics-trend__previous-point" d={`M${x(0)},${y(prior[0].soLuong) - 5.5} l5.5,5.5 -5.5,5.5 -5.5,-5.5 Z`} />}
          {peak > 0 && !showTooltip && <g className="analytics-trend__peak">
            <line className="analytics-trend__peak-leader" x1={x(peakIndex)} x2={x(peakIndex)} y1={y(peak) - 7} y2={y(peak) - 12} />
            <rect x={badgeX} y={y(peak) - 35} width={badgeWidth} height={21} rx={3} />
            <text x={badgeX + badgeWidth / 2} y={y(peak) - 21} textAnchor="middle">{badgeText}</text>
            <circle className="analytics-trend__peak-halo" cx={x(peakIndex)} cy={y(peak)} r={8} />
            <circle className="analytics-trend__peak-point" cx={x(peakIndex)} cy={y(peak)} r={3.5} />
          </g>}
          {peak === 0 && !showTooltip && <text className="analytics-trend__zero" x={left} y={17}>Chưa có check-in trong kỳ này</text>}
          {showTooltip && <g>
            <line className="analytics-trend__cursor" x1={x(activeIndex)} x2={x(activeIndex)} y1={TOP} y2={BOTTOM} />
            {activePrior && <path className="analytics-trend__previous-point" d={`M${x(activeIndex)},${y(activePrior.soLuong) - 4.5} l4.5,4.5 -4.5,4.5 -4.5,-4.5 Z`} />}
            {active && <><circle className="analytics-trend__active-halo" cx={x(activeIndex)} cy={y(active.soLuong)} r={8} /><circle className="analytics-trend__peak-point" cx={x(activeIndex)} cy={y(active.soLuong)} r={4} /></>}
          </g>}
        </svg>
        {showTooltip && <div className="analytics-trend__tooltip" aria-hidden="true" style={{ left: tooltipX, width: tooltipWidth }}>
          <div className="analytics-trend__tooltip-heading">NGÀY {activeIndex + 1} TRONG KỲ</div>
          <div className="analytics-trend__tooltip-row">
            <div><span className="analytics-trend__series-label"><i />Kỳ này · nét liền</span><span className="analytics-trend__date">{active ? displayDay(active.ngay, true) : 'Không có số liệu'}</span></div>
            <strong>{active ? number.format(active.soLuong) : '—'}<small>{active ? 'lượt check-in' : 'chưa có dữ liệu'}</small></strong>
          </div>
          {comparison && <div className="analytics-trend__tooltip-row analytics-trend__tooltip-row--previous">
            <div><span className="analytics-trend__series-label"><i />Kỳ trước · nét đứt</span><span className="analytics-trend__date">{activePrior ? displayDay(activePrior.ngay, true) : 'Không có số liệu'}</span></div>
            <strong>{activePrior ? number.format(activePrior.soLuong) : '—'}<small>{activePrior ? 'lượt check-in' : 'chưa có dữ liệu'}</small></strong>
          </div>}
          {active && active.soLuong === peak && peak > 0 && <div className="analytics-trend__tooltip-peak">Đỉnh kỳ này{peakTies > 1 ? ` · ${peakTies} ngày cùng mức` : ''}</div>}
        </div>}
      </div>}
  </figure>
}
