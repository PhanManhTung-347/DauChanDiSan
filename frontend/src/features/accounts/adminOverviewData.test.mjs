// Run from frontend: node --test src/features/accounts/adminOverviewData.test.mjs
// Contract-level fixtures only: no HTTP, authentication, database writes, or generated dashboard data.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { axisTicks, contributionSnapshot, dailySeries, displayDay, isCount, previousRange, rangeError, reportRange, validRows } from './adminOverviewData.ts'

test('7 / 30 / 90 days are inclusive Vietnam calendar bounds, crossing years and leap days', () => {
  assert.deepEqual(reportRange('2026-12-17', 7), { tu: '2026-12-11', den: '2026-12-17' })
  assert.deepEqual(reportRange('2026-12-17', 30), { tu: '2026-11-18', den: '2026-12-17' })
  assert.deepEqual(reportRange('2026-12-17', 90), { tu: '2026-09-19', den: '2026-12-17' })
  assert.deepEqual(reportRange('2026-01-03', 7), { tu: '2025-12-28', den: '2026-01-03' })
  assert.deepEqual(reportRange('2024-03-02', 7), { tu: '2024-02-25', den: '2024-03-02' })
})

test('custom intervals match the report endpoint and reject malformed or oversized dates', () => {
  for (const r of [{tu:'2024-01-01',den:'2024-12-31'}, {tu:'2026-02-02',den:'2026-02-02'}]) assert.equal(rangeError(r),'')
  for (const r of [{tu:'2023-12-31',den:'2024-12-31'}, {tu:'2026-01-02',den:'2026-01-01'}, {tu:'2026-02-30',den:'2026-03-02'}, {tu:'2000-01-01',den:''}, {tu:'1999-12-31',den:'2000-01-01'}]) assert.ok(rangeError(r).length)
})

test('comparison uses the preceding non-overlapping interval of the same length', () => {
  assert.deepEqual(previousRange({tu:'2024-03-01',den:'2024-03-03'}),{tu:'2024-02-27',den:'2024-02-29'})
  assert.deepEqual(previousRange({tu:'2026-01-01',den:'2026-01-01'}),{tu:'2025-12-31',den:'2025-12-31'})
  assert.equal(previousRange({tu:'2000-01-02',den:'2000-01-05'}),undefined)
})

test('daily SQL GROUP BY gaps become zero only after a successful daily payload', () => {
  const range = { tu: '2024-02-28', den: '2024-03-01' }
  const source = [{ ngay: '2024-03-01', soLuong: 4 }, { ngay: '2024-02-28', soLuong: 2 }]
  assert.deepEqual(dailySeries(source, range), [
    { ngay: '2024-02-28', soLuong: 2 }, { ngay: '2024-02-29', soLuong: 0 }, { ngay: '2024-03-01', soLuong: 4 },
  ])
  assert.equal(source[0].ngay, '2024-03-01', 'source order is not mutated')
  assert.deepEqual(dailySeries([], range)?.map(row => row.soLuong), [0, 0, 0])
  assert.equal(dailySeries(undefined, range), undefined)
})

test('invalid, duplicate, or out-of-period series are unavailable, not fabricated zeros', () => {
  const range = { tu: '2026-01-01', den: '2026-01-07' }
  for (const rows of [null, {}, [{ ngay: null, soLuong: 2 }], [{ ngay: '2026-01-08', soLuong: 2 }],
    [{ ngay: '2026-01-01', soLuong: -1 }], [{ ngay: '2026-01-01', soLuong: 1.5 }],
    [{ ngay: '2026-01-01', soLuong: 1 }, { ngay: '2026-01-01', soLuong: 3 }]]) {
    assert.equal(dailySeries(rows, range), undefined)
  }
  assert.equal(dailySeries([{ ngay: '2026-02-30', soLuong: 1 }], { tu: '2026-02-01', den: '2026-03-02' }), undefined)
  assert.equal(dailySeries([{ ngay: '2026-13-01', soLuong: 1 }], { tu: '2026-01-01', den: '2027-01-01' }), undefined)
})

test('top-visit and booking GROUP BY counts preserve unknown states and zero', () => {
  assert.equal(validRows([]), true)
  assert.equal(validRows([{ ten: 'Di sản', soLuong: 0 }]), true)
  assert.equal(validRows([{ ten: 'TRANG_THAI_MOI', soLuong: 3 }]), true)
  for (const rows of [undefined, null, {}, [{ ten: '', soLuong: 2 }], [{ ten: 'Di sản', soLuong: '3' }], [{ ten: 'Di sản', soLuong: NaN }]]) {
    assert.equal(validRows(rows), false)
  }
})

test('contribution snapshot is independent of reporting dates; empty groups are zero, failures unknown', () => {
  const rows = [{ trangThai: 'CHO_DUYET', soLuong: 2 }, { trangThai: 'DA_DUYET', soLuong: 5 }]
  assert.equal(contributionSnapshot(rows)?.get('CHO_DUYET'), 2)
  assert.equal(contributionSnapshot(rows)?.get('DA_RUT') ?? 0, 0)
  assert.equal(contributionSnapshot([])?.size, 0)
  assert.equal(contributionSnapshot(undefined), undefined)
  assert.equal(contributionSnapshot([{ trangThai: 'CHO_DUYET', soLuong: null }]), undefined)
  assert.equal(contributionSnapshot([...rows, rows[0]]), undefined)
})

test('display and axis helpers use exact integer counts, including a legible zero baseline', () => {
  assert.equal(displayDay('2026-12-17'), '17/12')
  assert.equal(displayDay('2026-12-17', true), '17/12/2026')
  assert.equal(isCount(0), true)
  for (const n of [null, undefined, '5', -1, 1.5, Infinity, NaN]) assert.equal(isCount(n), false)
  assert.deepEqual(axisTicks(0), [0, 1])
  for (const max of [1, 2, 7, 100, 851, 2000]) {
    const ticks = axisTicks(max)
    assert.equal(ticks[0], 0)
    assert.ok(ticks.at(-1) >= max)
    assert.ok(ticks.every((n, i) => Number.isInteger(n) && (i === 0 || n > ticks[i - 1])))
  }
})
