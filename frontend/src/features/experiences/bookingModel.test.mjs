// Run from frontend: node --test src/features/experiences/bookingModel.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  bookingTimingBadge,
  canMemberCancel,
  formatDurationMinutes,
  hasNextBookingPage,
  resolveBookingCover,
  summarizeBookingCounts,
  vnBookingTimeRange,
} from './bookingModel.ts'

test('canMemberCancel strictly allows pending or confirmed bookings only before start time', () => {
  const start = '2026-12-20T02:00:00Z'
  const before = Date.parse('2026-12-20T01:59:59Z')
  const exact = Date.parse('2026-12-20T02:00:00Z')
  const base = {
    yeuCauId: 1,
    traiNghiemId: 1,
    lichTraiNghiemId: 1,
    tenTraiNghiem: 'Nặn gốm Thanh Hà',
    batDauUtc: start,
    soNguoi: 2,
  }

  assert.equal(canMemberCancel({ ...base, trangThai: 'CHO_XAC_NHAN' }, before), true)
  assert.equal(canMemberCancel({ ...base, trangThai: 'DA_XAC_NHAN' }, before), true)
  assert.equal(canMemberCancel({ ...base, trangThai: 'CHO_XAC_NHAN' }, exact), false)
  assert.equal(canMemberCancel({ ...base, trangThai: 'DA_XAC_NHAN' }, exact), false)
  assert.equal(canMemberCancel({ ...base, trangThai: 'DA_THAM_GIA' }, before), false)
  assert.equal(canMemberCancel({ ...base, trangThai: 'TU_CHOI' }, before), false)
  assert.equal(canMemberCancel({ ...base, trangThai: 'DA_HUY' }, before), false)
})

test('resolveBookingCover prefers real experience cover, then illustration, then real heritage cover, ignoring demo/ paths', () => {
  assert.equal(
    resolveBookingCover(
      { anhBiaPath: 'uploads/exp.webp', anhDiSanPath: 'uploads/her.webp', slugDiSan: 'pho-co-hoi-an' },
      '/images/trai-nghiem/thanh-ha-san-pham.webp',
    ),
    '/api/media?path=uploads%2Fexp.webp',
  )

  assert.equal(
    resolveBookingCover(
      { anhBiaPath: 'demo/placeholder.jpg', anhDiSanPath: 'uploads/her.webp', slugDiSan: 'pho-co-hoi-an' },
      '/images/trai-nghiem/thanh-ha-san-pham.webp',
    ),
    '/images/trai-nghiem/thanh-ha-san-pham.webp',
  )

  assert.equal(
    resolveBookingCover(
      { anhBiaPath: 'demo/placeholder.jpg', anhDiSanPath: 'uploads/her.webp', slugDiSan: 'pho-co-hoi-an' },
      null,
    ),
    '/api/media?path=uploads%2Fher.webp',
  )

  assert.equal(
    resolveBookingCover(
      { anhBiaPath: null, anhDiSanPath: 'demo/heritage.jpg', slugDiSan: 'chua-thien-mu' },
      null,
    ),
    '/images/di-san/thien-mu.webp',
  )

  assert.equal(
    resolveBookingCover(
      { anhBiaPath: null, anhDiSanPath: null, slugDiSan: 'unknown-slug' },
      null,
    ),
    null,
  )
})

test('summarizeBookingCounts computes total, active, attended, and per-status breakdown', () => {
  assert.equal(summarizeBookingCounts(undefined).total, undefined)
  const summary = summarizeBookingCounts([
    { trangThai: 'CHO_XAC_NHAN', soLuong: 2 },
    { trangThai: 'DA_XAC_NHAN', soLuong: 3 },
    { trangThai: 'DA_THAM_GIA', soLuong: 4 },
    { trangThai: 'DA_HUY', soLuong: 1 },
  ])
  assert.equal(summary.total, 10)
  assert.equal(summary.active, 5)
  assert.equal(summary.attended, 4)
  assert.equal(summary.byStatus.TU_CHOI, undefined)
})

test('hasNextBookingPage honors page size 30 and exact totals across filters', () => {
  assert.equal(hasNextBookingPage(1, 30, 60), true)
  assert.equal(hasNextBookingPage(1, 30, 30), false)
  assert.equal(hasNextBookingPage(1, 12, 12), false)
  assert.equal(hasNextBookingPage(1, 30, undefined), true)
  assert.equal(hasNextBookingPage(5000, 30, 999999), false)
})

test('Vietnam time range, duration formatting and timing badges render cleanly', () => {
  assert.equal(formatDurationMinutes(45), '45 phút')
  assert.equal(formatDurationMinutes(120), '2 giờ')
  assert.equal(formatDurationMinutes(150), '2 giờ 30 phút')
  assert.equal(formatDurationMinutes(0), null)

  const sameDay = vnBookingTimeRange('2026-12-20T02:00:00Z', '2026-12-20T04:30:00Z')
  assert.ok(sameDay.includes('09:00 – 11:30'))

  const now = Date.parse('2026-12-20T00:00:00Z')
  assert.equal(
    bookingTimingBadge({ trangThai: 'DA_XAC_NHAN', batDauUtc: '2026-12-20T02:00:00Z', ketThucUtc: '2026-12-20T04:00:00Z' }, now),
    'Còn khoảng 2 giờ',
  )
  assert.equal(
    bookingTimingBadge({ trangThai: 'DA_THAM_GIA', batDauUtc: '2026-12-10T02:00:00Z', ketThucUtc: null }, now),
    'Đã hoàn thành',
  )
})
