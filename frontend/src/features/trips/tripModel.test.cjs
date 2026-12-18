// Run: node --test src/features/trips/tripModel.test.cjs (Node 24+).
// Load the project's TypeScript modules in memory; no generated files or server required.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { stripTypeScriptTypes } = require('node:module')

function moduleUrl(file) {
  const source = stripTypeScriptTypes(readFileSync(join(__dirname, file), 'utf8'))
    .replace("from './proposal'", () => `from '${moduleUrl('proposal.ts')}'`)
  return 'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
}
const model = import(moduleUrl('tripModel.ts'))

test('manual order wins over clock time, including after replay of saved points', async () => {
  const { newStop, moveStopByOffset, reorderDayStops, buildSavePoints, savedStop, moveStopToDay } = await model
  const make = (id, day, gio) => ({ ...newStop({ id, ten: String(id), loai: 'DI_SAN' }, day, String(id)), gio })
  const stops = [make(1, 1, '08:30'), make(2, 2, ''), make(3, 1, '09:35:40')]
  const reordered = moveStopByOffset(stops, '3', -1)
  assert.deepEqual(reordered.map(s => s.key), ['3', '2', '1'])
  assert.deepEqual(reorderDayStops(reordered, 1, 0, 1), stops)
  const payload = buildSavePoints(reordered, '2028-02-28', '2028-02-29')
  assert.deepEqual(payload.map(p => [p.diSanId, p.ngay, p.thuTu, p.gio]), [[3,1,1,'09:35:40'], [1,1,2,'08:30:00'], [2,2,1,null]])
  const loaded = payload.flatMap(p => savedStop({ ...p, ngayDuKien: p.ngay === 1 ? '2028-02-28' : '2028-02-29',
    diemHanhTrinhId: p.diSanId, gioDuKien: p.gio }, '2028-02-28'))
  assert.deepEqual(buildSavePoints(loaded, '2028-02-28', '2028-02-29'), payload.map(p => ({ ...p, diemHanhTrinhId: p.diSanId })))
  assert.deepEqual(buildSavePoints(moveStopToDay(loaded, '3', 2), '2028-02-28', '2028-02-29')
    .map(p => [p.diSanId, p.ngay, p.thuTu]), [[1,1,1],[2,2,1],[3,2,2]])
})

test('progress respects planned order and excludes skipped points', async () => {
  const { summarizeProgress, visualStopProgress } = await model
  const points = ['DA_DI', 'XAC_THUC', 'BO_QUA', 'CHUA_DEN', 'CHUA_DEN'].map((trangThaiDiem, i) => ({
    trangThaiDiem, thuTu: i + 1, diemHanhTrinhId: i + 10, ngayDuKien: '2028-09-02',
  })).reverse()
  const progress = summarizeProgress(points)
  assert.deepEqual(progress, { total: 5, done: 2, verified: 1, manual: 1, skipped: 1, remaining: 2, percent: 40, nextStopId: 13 })
  assert.equal(visualStopProgress(points[1], progress.nextStopId), 'TIEP_THEO')
  assert.equal(summarizeProgress([]).percent, 0)
  assert.equal(summarizeProgress(points.slice(2)).nextStopId, null)
})

test('a new plan carries over scheduled stops but not identity, attendance or check-ins', async () => {
  const { buildDuplicateDraft } = await model
  const draft = buildDuplicateDraft({ hanhTrinh: { ngayBatDau: '2026-01-01', ngayKetThuc: '2026-01-02', tieuDe: 'Huế' },
    diem: [{ diemHanhTrinhId: 7, ngayDuKien: '2026-01-02', thuTu: 1, diSanId: 8, checkInId: 3, trangThaiDiem: 'XAC_THUC' }],
  }, '2028-02-28')
  assert.equal(draft.ngayKetThuc, '2028-02-29')
  assert.equal(draft.diem[0].ngay, 2)
  assert.equal(draft.diem[0].diSanId, 8)
  for (const key of ['diemHanhTrinhId', 'checkInId', 'trangThaiDiem']) assert.ok(!(key in draft.diem[0]))
})

test('imports validate kind/id pairs, deduplicate and enforce day bounds', async () => {
  const { parseThemParam, matchesOptionForKey, parseDayParam } = await model
  const { items, invalidCount } = parseThemParam('DI_SAN:1,TRAI_NGHIEM:2,LUU_TRU:3,AN_UONG:4,DI_SAN:1,LOST:5,DI_SAN:0,DI_SAN:2147483648,AN_UONG:4.5')
  assert.equal(invalidCount, 4)
  assert.equal(items.length, 4)
  assert.ok(matchesOptionForKey({ loai: 'AN_UONG', id: 4 }, items[3]))
  assert.ok(!matchesOptionForKey({ loai: 'LUU_TRU', id: 4 }, items[3]))
  assert.equal(parseDayParam('90'), 90)
  assert.equal(parseDayParam('91', 0), 0)
  assert.equal(parseDayParam('-1', 0), 0)
})

test('cost totals distinguish unknown and free stops; invalid edits cannot save', async () => {
  const { newStop, calcBudget, formatBudget, buildSavePoints } = await model
  const stops = [newStop({ id: 1, loai: 'DI_SAN' }, 1, '1'),
    newStop({ id: 2, loai: 'TRAI_NGHIEM', giaVnd: 0, donViTinh: 'NGUOI_LUOT' }, 1, '2'),
    { ...newStop({ id: 3, loai: 'LUU_TRU', giaVnd: 450000, donViTinh: 'PHONG_DEM' }, 2, '3'), soLuong: 3 }]
  assert.equal(calcBudget(stops).total, 1350000)
  assert.deepEqual(calcBudget(stops, 1), { total: 0, pricedCount: 1, unpricedCount: 1, stopCount: 2 })
  assert.equal(formatBudget(calcBudget([])), '0 đ')
  assert.equal(formatBudget(calcBudget([stops[0]])), 'Chưa có giá')
  assert.equal(formatBudget(calcBudget([stops[1]])), 'Miễn phí')
  assert.equal(formatBudget(calcBudget(stops)), '1.350.000 đ')
  assert.throws(() => buildSavePoints(stops, '2028-02-28', '2028-02-28'))
  assert.throws(() => buildSavePoints(stops, '2028-02-28', '2028-09-28'))
  assert.throws(() => buildSavePoints([{ ...stops[2], soLuong: 0 }], '2028-02-28', '2028-02-29'))
})
