import { Link } from 'react-router-dom'
import { Award } from 'lucide-react'
import { useResource } from '../../shared/hooks'
import { LoadState } from '../../shared/ui'

type Rewards = { diem: number; chiTiet: {lyDo: string; diem: number}[]; thanhTich: {ten: string; tenHuyHieu: string | null}[] }

export function StampRewards({ id }: { id: number }) {
  const result = useResource<Rewards>(`/cong-dong/check-in/${id}`)
  const rewards = result.data
  return <div className="ci-rewards">
    <LoadState {...result} retry={result.reload} />
    {rewards && <>
      <strong><Award size={19} /> {rewards.diem ? `+${rewards.diem} điểm di sản` : 'Dấu chân này không có điểm mới'}</strong>
      {rewards.chiTiet.map(item => <p key={item.lyDo}>{item.lyDo} · +{item.diem}</p>)}
      {rewards.thanhTich.map((item, i) => <p key={i}>Hoàn thành “{item.ten}”{item.tenHuyHieu && ` · Huy hiệu ${item.tenHuyHieu}`}</p>)}
    </>}
    <Link className="text-link" to="/ho-chieu">Xem hộ chiếu và lịch sử điểm</Link>
  </div>
}
