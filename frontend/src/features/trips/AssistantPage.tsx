import { useSession } from '../accounts/session'
import AssistantChat from './AssistantChat'

export default function AssistantPage() {
  const { profile } = useSession()
  return profile && <AssistantChat key={profile.nguoiDungId} profile={profile} />
}
