import { api } from '../../shared/api'
import type { Trip } from '../../shared/types'
import type { StopProgress, TripStatus } from './tripModel'

type Revision = Pick<Trip, 'hanhTrinhId' | 'phienBan'>

export async function changeTripStatus(trip: Revision, trangThai: TripStatus) {
  if (!trip.phienBan) throw new Error('Thiếu phiên bản hành trình. Vui lòng tải lại.')
  await api(`/hanh-trinh/${trip.hanhTrinhId}/trang-thai`, 'PUT', { phienBan: trip.phienBan, trangThai })
}

export async function markStop(trip: Revision, pointId: number, trangThai: Exclude<StopProgress, 'XAC_THUC'>) {
  if (!trip.phienBan) throw new Error('Thiếu phiên bản hành trình. Vui lòng tải lại.')
  await api(`/hanh-trinh/${trip.hanhTrinhId}/diem/${pointId}/tien-do`, 'PUT', { phienBan: trip.phienBan, trangThai })
}
