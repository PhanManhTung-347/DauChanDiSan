export type Score = { hang: number; diem: number; soBai: number }
export type Leader = Score & { nguoiDungId: number; hoTen: string; anhDaiDienPath?: string }

export const level = (points: number) => points >= 150 ? 'Người kể chuyện' : points >= 60 ? 'Người khám phá' : 'Người mở sổ'
