// Run from frontend: node --test src/features/accounts/ranking.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { level, nextLevel, rankingFilters } from './ranking.ts'

test('the current level starts at each threshold and nextLevel returns an absolute goal', () => {
  const tiers = [
    [0, 'Người mới khám phá', 100],
    [100, 'Người lữ hành', 300],
    [300, 'Nhà khám phá di sản', 700],
    [700, 'Nhà nghiên cứu di sản', 1500],
    [1500, 'Đại sứ di sản', null],
  ]
  for (const [start, title, goal] of tiers) {
    for (const points of [start, goal === null ? 9000 : goal - 1]) {
      assert.equal(level(points), title)
      assert.equal(nextLevel(points), goal)
    }
  }
})

test('each shareable ranking URL preserves both filters and the metric unit', () => {
  const units = { TONG_THE: 'điểm', KHAM_PHA: 'di sản', KIEN_THUC: 'bài', DONG_GOP: 'đóng góp' }
  for (const [loai, unit] of Object.entries(units)) {
    for (const ky of ['TUAN', 'THANG', 'TAT_CA']) {
      const { category, period } = rankingFilters(new URLSearchParams({ loai, ky }))
      assert.equal(category.key, loai)
      assert.equal(category.unit, unit)
      assert.equal(period.key, ky)
    }
  }
})

test('missing or unknown filters fall back independently to overall and all-time', () => {
  for (const [query, categoryKey, periodKey] of [
    ['', 'TONG_THE', 'TAT_CA'],
    ['loai=toString&ky=THANG', 'TONG_THE', 'THANG'],
    ['loai=KHAM_PHA&ky=unknown', 'KHAM_PHA', 'TAT_CA'],
  ]) {
    const { category, period } = rankingFilters(new URLSearchParams(query))
    assert.equal(category.key, categoryKey)
    assert.equal(period.key, periodKey)
  }
})
