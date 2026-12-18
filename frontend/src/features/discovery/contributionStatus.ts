export const contributionStatuses = [
  ['CHO_DUYET', 'Chờ duyệt'], ['DA_DUYET', 'Đã duyệt'],
  ['TU_CHOI', 'Từ chối'], ['DA_RUT', 'Đã rút'],
] as const

export type ContributionCount = { trangThai: string; soLuong: number }
export const contributionCountsPath = '/quan-tri/dong-gop-di-san/thong-ke'
