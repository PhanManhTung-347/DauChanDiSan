import { axisTicks, isCount, type Report } from './adminOverviewData'
import './ai-activity-chart.css'

const metrics = [
  { key: 'luotHoi', label: 'Lượt hỏi trợ lý' },
  { key: 'daLuu', label: 'Hành trình đã lưu' },
] as const
const exact = new Intl.NumberFormat('vi-VN')
const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 })
const tickLabel = (n: number) => n < 1000 ? exact.format(n) : compact.format(n)

type Series = { label: string; range: string; totals?: Report['totals'] }

export function AiActivityChart({ current, previous, loadingPrevious }: {
  current: Series; previous?: Series; loadingPrevious: boolean
}) {
  const series = previous ? [current, previous] : [current]
  const groups = metrics.map(({ key, label }) => ({
    label,
    bars: series.map(period => {
      const raw = period.totals?.[key]
      const value = isCount(raw) ? raw : undefined
      return { ...period, value, text: value === undefined ? 'chưa có số liệu' : exact.format(value) }
    }),
  }))
  const values = groups.flatMap(g => g.bars.map(b => b.value))
  const ticks = axisTicks(Math.max(0, ...values.filter(isCount)))
  const ceiling = ticks[ticks.length - 1]
  const summary = groups.map(g => `${g.label}: ${g.bars.map(b => `${b.label} (${b.range}): ${b.text}`).join('; ')}.`).join(' ')
  const missing = values.some(v => v === undefined)
  const empty = values.every(v => v === 0)

  return <figure className="ai-columns">
    <div className="ai-columns__legend" aria-hidden="true">{series.map((period, index) =>
      <span key={period.label} title={period.range}><i data-series={index}/>{period.label}</span>)}</div>
    <div role="img" aria-label={`Biểu đồ cột hoạt động AI. ${summary}`} className="ai-columns__visual">
      <div aria-hidden="true" className="ai-columns__plot">
        {ticks.map(tick => <div key={tick} className="ai-columns__grid" style={{ bottom: `${100 * tick / ceiling}%` }}><span>{tickLabel(tick)}</span></div>)}
        {groups.map(group => <div key={group.label} className="ai-columns__group">
          {group.bars.map((bar, index) => <div className="ai-columns__column" key={bar.label} data-series={index}
            title={`${group.label} · ${bar.label} (${bar.range}): ${bar.text}`}
            style={{ height: `${isCount(bar.value) ? 100 * bar.value / ceiling : 0}%` }}>
            <b>{isCount(bar.value) ? tickLabel(bar.value) : '—'}</b>
          </div>)}
        </div>)}
      </div>
      <div aria-hidden="true" className="ai-columns__axis">{groups.map(g => <span key={g.label}>{g.label}</span>)}</div>
    </div>
    {loadingPrevious ? <figcaption role="status">Đang tải kỳ trước…</figcaption> : missing ? <figcaption>— Chưa có số liệu cho cột này.</figcaption> : empty ? <figcaption>Chưa ghi nhận hoạt động AI trong khoảng thời gian hiển thị.</figcaption> : null}
  </figure>
}
