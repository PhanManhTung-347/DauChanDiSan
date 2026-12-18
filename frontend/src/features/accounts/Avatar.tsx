import { UserRound } from 'lucide-react'
import { mediaUrl } from '../../shared/api'

export function Avatar({ path, name }: { path?: string; name: string }) {
  return <span className="avatar"><UserRound size={24} aria-hidden="true" />{path && !path.startsWith('demo/') &&
    <img key={path} src={mediaUrl(path)} alt={'Ảnh đại diện ' + name} onError={e => { e.currentTarget.hidden = true }} />}</span>
}
