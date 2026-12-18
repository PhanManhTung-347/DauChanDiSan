// Run from frontend: node --test src/features/discovery/contributionModel.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildSubmissionPayload,
  createInitialDraft,
  draftFromRejected,
  filterHeritageChoices,
  formatCoordinate,
  formatFileSize,
  hasErrors,
  isValidHttpUrl,
  MAX_DESCRIPTION_LENGTH,
  MAX_IMAGE_BYTES,
  MAX_TITLE_LENGTH,
  parseCoordinate,
  summarizeContributionCounts,
  validateAll,
  validateImageFile,
  validateStep1,
  validateStep2,
} from './contributionModel.ts'

test('createInitialDraft separates DI_SAN_MOI and direct diSanId BO_SUNG flows', () => {
  const newPlace = createInitialDraft()
  assert.equal(newPlace.type, 'DI_SAN_MOI')
  assert.equal(newPlace.heritageId, '')

  const supplement = createInitialDraft(' 42 ')
  assert.equal(supplement.type, 'BO_SUNG')
  assert.equal(supplement.heritageId, '42')
})

test('validateStep1 and validateStep2 enforce distinct rules per contribution type', () => {
  const emptyNew = createInitialDraft()
  const e1 = validateStep1(emptyNew, false)
  assert.ok(e1.provinceId)
  assert.ok(e1.kindId)
  assert.ok(e1.title)
  assert.ok(e1.description)
  assert.equal(e1.heritageId, undefined)

  const e2 = validateStep2(emptyNew)
  assert.ok(e2.address)
  assert.ok(e2.lat)
  assert.ok(e2.lng)

  const validNew = {
    ...emptyNew,
    provinceId: '2',
    kindId: '3',
    title: 'Đình làng Kim Bồng',
    description: 'Kiến trúc gỗ truyền thống nổi tiếng của thợ mộc Kim Bồng.',
    address: 'Xã Cẩm Kim, Hội An',
    lat: '15.873210',
    lng: '108.321090',
    urlNguon: 'https://example.org/kim-bong',
  }
  assert.equal(hasErrors(validateAll(validNew, false)), false)

  const supplement = createInitialDraft('12')
  const s1Missing = validateStep1({ ...supplement, title: 'Tư liệu mới', description: 'Chi tiết' }, false)
  assert.ok(s1Missing.heritageId)
  assert.equal(s1Missing.provinceId, undefined)

  const s1Ok = validateStep1({ ...supplement, title: 'Tư liệu mới', description: 'Chi tiết' }, true)
  assert.equal(hasErrors(s1Ok), false)
  // BO_SUNG never requires address or coordinates in step 2
  assert.equal(hasErrors(validateStep2(supplement)), false)
})

test('validation rejects oversized text, bad coordinates, non-http URLs and invalid images', () => {
  assert.equal(isValidHttpUrl(''), true)
  assert.equal(isValidHttpUrl('https://di-san.vn/ho-so'), true)
  assert.equal(isValidHttpUrl('http://example.com'), true)
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false)
  assert.equal(isValidHttpUrl('ftp://files.example.com/a.pdf'), false)

  assert.equal(parseCoordinate('90.1', -90, 90), undefined)
  assert.equal(parseCoordinate('-180.5', -180, 180), undefined)
  assert.equal(parseCoordinate('15.87725', -90, 90), 15.87725)
  assert.equal(formatCoordinate(15.8772504), '15.87725')

  assert.equal(validateImageFile(null), undefined)
  assert.equal(validateImageFile({ size: 1024, type: 'image/webp' }), undefined)
  assert.ok(validateImageFile({ size: 0, type: 'image/jpeg' }))
  assert.ok(validateImageFile({ size: MAX_IMAGE_BYTES + 1, type: 'image/png' }))
  assert.ok(validateImageFile({ size: 1024, type: 'image/svg+xml' }))

  const tooLong = {
    ...createInitialDraft('5'),
    title: 'a'.repeat(MAX_TITLE_LENGTH + 1),
    description: 'b'.repeat(MAX_DESCRIPTION_LENGTH + 1),
  }
  const errs = validateStep1(tooLong, true)
  assert.ok(errs.title)
  assert.ok(errs.description)
})

test('buildSubmissionPayload emits clean mutually exclusive fields per type', () => {
  const newDraft = {
    ...createInitialDraft(),
    provinceId: '7',
    kindId: '4',
    title: '  Chùa Cầu  ',
    description: '  Biểu tượng phố cổ Hội An  ',
    address: '  Đường Trần Phú, Hội An  ',
    lat: '15.8771',
    lng: '108.3261',
    urlNguon: ' https://hoian.example.vn ',
  }
  const newPayload = buildSubmissionPayload(newDraft, 'req-1', 'private/1/photo.jpg')
  assert.deepEqual(newPayload, {
    maYeuCau: 'req-1',
    loai: 'DI_SAN_MOI',
    tieuDe: 'Chùa Cầu',
    noiDung: 'Biểu tượng phố cổ Hội An',
    urlNguon: 'https://hoian.example.vn',
    anhPath: 'private/1/photo.jpg',
    diSanId: null,
    tinhThanhId: 7,
    loaiDiSanId: 4,
    diaChi: 'Đường Trần Phú, Hội An',
    viDo: 15.8771,
    kinhDo: 108.3261,
  })

  const suppDraft = {
    ...newDraft,
    type: 'BO_SUNG',
    heritageId: '99',
    urlNguon: '',
  }
  const suppPayload = buildSubmissionPayload(suppDraft, 'req-2', null)
  assert.deepEqual(suppPayload, {
    maYeuCau: 'req-2',
    loai: 'BO_SUNG',
    tieuDe: 'Chùa Cầu',
    noiDung: 'Biểu tượng phố cổ Hội An',
    urlNguon: null,
    anhPath: null,
    diSanId: 99,
    tinhThanhId: null,
    loaiDiSanId: null,
    diaChi: null,
    viDo: null,
    kinhDo: null,
  })
})

test('draftFromRejected prefills fields and preserves original photo path for a new submission', () => {
  const draft = draftFromRejected({
    dongGopId: 55,
    nguoiDungId: 3,
    loai: 'DI_SAN_MOI',
    tieuDe: 'Nhà cổ Tân Ký',
    noiDung: 'Mô tả ban đầu',
    trangThai: 'TU_CHOI',
    lyDo: 'Cần bổ sung địa chỉ chi tiết hơn.',
    anhPath: 'private/3/old.webp',
    diaChi: '101 Nguyễn Thái Học',
    viDo: 15.876543,
    kinhDo: 108.327654,
    tinhThanhId: 4,
    loaiDiSanId: 2,
    urlNguon: 'https://example.vn/tan-ky',
    taoLucUtc: '2026-12-01T00:00:00Z',
  })
  assert.equal(draft.retryingFromId, 55)
  assert.equal(draft.retryingReason, 'Cần bổ sung địa chỉ chi tiết hơn.')
  assert.equal(draft.existingPhotoPath, 'private/3/old.webp')
  assert.equal(draft.provinceId, '4')
  assert.equal(draft.kindId, '2')
  assert.equal(draft.lat, '15.876543')
  assert.equal(draft.lng, '108.327654')
})

test('summarizeContributionCounts, formatFileSize and filterHeritageChoices work accurately', () => {
  assert.equal(summarizeContributionCounts(undefined).total, undefined)
  const summary = summarizeContributionCounts([
    { trangThai: 'CHO_DUYET', soLuong: 2 },
    { trangThai: 'DA_DUYET', soLuong: 5 },
    { trangThai: 'TU_CHOI', soLuong: 1 },
  ])
  assert.equal(summary.total, 8)
  assert.equal(summary.byStatus.CHO_DUYET, 2)
  assert.equal(summary.byStatus.DA_RUT, undefined)

  assert.equal(formatFileSize(512), '512 B')
  assert.equal(formatFileSize(2048), '2,0 KB')
  assert.equal(formatFileSize(2 * 1024 * 1024), '2,00 MiB')

  const places = [
    { diSanId: 1, slug: 'a', ten: 'Chùa Thiên Mụ', tomTat: '', tinhThanh: 'Huế', tinhThanhId: 1, loaiDiSan: 'Di tích', loaiDiSanId: 1, viDo: 0, kinhDo: 0, diaChi: 'Kim Long' },
    { diSanId: 2, slug: 'b', ten: 'Phố cổ Hội An', tomTat: '', tinhThanh: 'Quảng Nam', tinhThanhId: 2, loaiDiSan: 'Phố cổ', loaiDiSanId: 2, viDo: 0, kinhDo: 0, diaChi: 'Hội An' },
  ]
  assert.equal(filterHeritageChoices(places, 'huế').length, 1)
  assert.equal(filterHeritageChoices(places, '').length, 2)
})
