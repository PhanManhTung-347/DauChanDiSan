export type Challenge = {
  thuThachId: number; ten: string; moTa: string
  loai: 'CHECK_IN' | 'KIEN_THUC' | 'TRAI_NGHIEM' | 'TINH_THANH' | 'NHAT_KY' | 'DONG_GOP'
  diSanId: number | null; tinhThanhId: number | null; loaiDiSanId: number | null; traiNghiemId: number | null
  mucTieu: number; soDaDat: number; diemThuong: number; tenHuyHieu: string | null; hoanThanhLucUtc: string | null
  batDauUtc: string; ketThucUtc: string | null; slug: string | null; tenDiaDiem: string | null
}
export type Community = {
  diem: number; hang: number | null; soDiSan: number; soTinh: number; soBai: number; soTraiNghiem: number
  soDongGop: number; soHuyHieu: number; soHoanThanh: number; thuThach: Challenge[]
  daCheckIn: number[]; daHoc: number[]; daThamGia: number[]
  diemDen?: { diSanId: number | null; traiNghiemId: number | null; tinhThanhId: number; loaiDiSanId: number; laMau: boolean }[]
  hanhTrinh: {
    hanhTrinhId: number; tieuDe: string; diSanIds: number[]; tinhThanhIds: number[]
    traiNghiemIds: number[]; loaiDiSanIds: number[]
  } | null
}
