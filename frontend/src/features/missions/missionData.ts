export type Mission = {
  nhiemVuId: number; ten: string; moTa: string; loai: string; slugBaiDoc?: string; diSanId?: number | null; tenHuyHieu?: string
  tenLoaiDiSan?: string; soCauHoi: number; mucTieu?: number; soDaDat?: number; hoanThanhLucUtc?: string; daNhanDiem: boolean
}
export const missionKinds = [
  { key: 'all', label: 'Tất cả nhiệm vụ' },
  { key: 'reading', label: 'Đọc & khám phá' },
  { key: 'quiz', label: 'Thử thách kiến thức' },
  { key: 'checkin', label: 'Check-in di sản' },
] as const
export type MissionKind = typeof missionKinds[number]['key']
export const missionKind = (m: Mission): Exclude<MissionKind, 'all'> => m.slugBaiDoc ? 'reading' : m.loai === 'QUIZ' ? 'quiz' : 'checkin'
export const missionCompleted = (m: Mission) => !!m.hoanThanhLucUtc || (!!m.slugBaiDoc && !m.tenHuyHieu && m.daNhanDiem)
export const progressPercent = (m: Mission) => m.mucTieu != null && m.mucTieu > 0 && m.soDaDat != null && m.soDaDat >= 0
  ? Math.min(100, 100 * m.soDaDat / m.mucTieu) : undefined
