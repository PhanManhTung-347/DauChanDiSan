import { useEffect, useRef, useState } from 'react'
import { api, ApiError, errorText } from '../../shared/api'
import { useResource } from '../../shared/hooks'
import type { Profile } from '../../shared/types'
import type { Proposal } from './proposal'

export type ReferenceCard = {
  kind: 'place' | 'activity' | 'service' | 'mission' | 'challenge' | 'trip' | 'help'
  id: number; name: string; image?: string; url?: string; description?: string; price?: number; distanceKm?: number
}
export type Costs = {
  tickets?: number | null; activities?: number | null; food?: number | null; lodging?: number | null; transport?: number | null
  total?: number | null; budget?: number | null; unknown: boolean
}
type Extras = {
  cards?: ReferenceCard[]; costs?: Costs; warnings?: string[]; suggestions?: string[]; feedback?: boolean | null
}
export type Message = {
  tinNhanAiId: number; vai: string; noiDung: string; deXuatHanhTrinhJson?: string; boSung?: Extras
  nguon?: { tieuDeKhiTrich: string; urlKhiTrich?: string }[]
}
type Chat = { hoiThoaiId: number; nguoiDungId?: number; tieuDe: string; taoLucUtc: string; daLuuTru: boolean }
type Log = { hoiThoai: Chat; tinNhan: Message[] }
type Reply = Proposal & {
  tinNhanAiId: number; traLoi: string; boSung?: Extras
  nguon?: { tieuDe?: string; loai: string; url?: string }[]
}

function assistantMessage(reply: Reply): Message {
  const { tinNhanAiId, traLoi, boSung, nguon, diem, ngayKhoiHanh, soNgay } = reply
  return {
    tinNhanAiId, vai: 'ASSISTANT', noiDung: traLoi, boSung,
    nguon: nguon?.map(s => ({ tieuDeKhiTrich: s.tieuDe ?? s.loai, urlKhiTrich: s.url })),
    deXuatHanhTrinhJson: diem?.length ? JSON.stringify({ diem, ngayKhoiHanh, soNgay }) : undefined,
  }
}

// Tabs can edit different chats. Only the ID survives a reload, never prompts or coordinates.
function selected(key: string) {
  try {
    const id = Number(sessionStorage.getItem(key))
    if (Number.isSafeInteger(id) && id > 0) return id
  } catch { /* Private browsing may block storage. */ }
}

const endpoint = '/ai/hoi-thoai'
export function useAssistant(profile: Profile) {
  const key = 'dcds:tro-ly:' + profile.nguoiDungId
  const status = useResource<{ daCauHinh: boolean }>('/ai/trang-thai')
  const history = useResource<Chat[]>(endpoint)
  const [chat, setChat] = useState(() => selected(key))
  const [log, setLog] = useState<Log>()
  const [loading, setLoading] = useState(!!chat)
  const [loadError, setLoadError] = useState('')
  const [revision, setRevision] = useState(0)
  const [title, setTitle] = useState('')
  const [draft, setDraft] = useState('')
  const [days, setDays] = useState('')
  const [departure, setDeparture] = useState('')
  const [personalize, setPersonalize] = useState(false)
  const [shareLocation, setShareLocation] = useState(false)
  const [pending, setPending] = useState('')
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const retry = useRef<{ signature: string; id: string } | null>(null)
  const messages = log?.tinNhan ?? []
  const archived = !!log?.hoiThoai.daLuuTru
  const busy = !!pending
  const canSend = !!(status.data?.daCauHinh && !busy && !loading && !loadError && !archived && draft.trim())

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!chat || !loading) return
    const abort = new AbortController()
    api<Log>(`${endpoint}/${chat}`, 'GET', undefined, abort.signal).then(data => {
      if (abort.signal.aborted) return
      const row = data.hoiThoai
      if (row.hoiThoaiId !== chat || (row.nguoiDungId != null && row.nguoiDungId !== profile.nguoiDungId)) {
        throw new Error('Không tìm thấy hội thoại của bạn.')
      }
      setLog(data)
      setLoading(false)
    }).catch(err => {
      if (!abort.signal.aborted) { setLoadError(errorText(err)); setLoading(false) }
    })
    return () => abort.abort()
  }, [chat, profile.nguoiDungId, loading, revision])

  function remember(id?: number) {
    setChat(id)
    try {
      if (id) sessionStorage.setItem(key, String(id))
      else sessionStorage.removeItem(key)
    } catch { /* Keep the in-memory selection. */ }
  }

  function reload() {
    setLoadError(''); setLoading(true); setRevision(v => v + 1)
  }

  function switchChat(id?: number) {
    if (busy) return false
    if (id && chat === id) { reload(); return true }
    if (draft.trim() && !confirm('Bỏ câu hỏi chưa gửi để chuyển hội thoại?')) return false
    remember(id)
    setLog(undefined); setLoading(!!id); setLoadError(''); setTitle(''); setDraft(''); setError('')
    setDays(''); setDeparture(''); setPersonalize(false); setShareLocation(false); retry.current = null
    return true
  }

  async function send() {
    if (!canSend || request.current) return
    const question = draft.trim()
    const abort = new AbortController()
    const { signal } = abort
    request.current = abort
    setPending(question); setError(''); setShareLocation(false)
    let row = log?.hoiThoai
    try {
      let location
      if (shareLocation) {
        setLocating(true)
        try {
          const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, maximumAge: 0 })
          })
          if (signal.aborted) return
          location = { viDo: coords.latitude, kinhDo: coords.longitude }
        } catch {
          throw new Error('Không lấy được vị trí. Bạn có thể gửi lại không kèm GPS hoặc nhập tên địa điểm.')
        } finally { if (!signal.aborted) setLocating(false) }
      }
      if (!row) {
        const created = await api<Chat>(endpoint, 'POST', {
          tieuDe: title.trim() || [...question].slice(0, 70).join(''),
        }, signal)
        if (signal.aborted) return
        row = created
        remember(row.hoiThoaiId)
        setLog({ hoiThoai: row, tinNhan: [] })
        history.reload()
      }
      const fields = {
        cauHoi: question, soNgay: days ? Number(days) : undefined, ngayKhoiHanh: departure || undefined,
        tinNhanTruocId: messages.at(-1)?.tinNhanAiId ?? 0, caNhanHoa: !!profile.choPhepCaNhanHoa && personalize,
      }
      // An ambiguous network failure must not create a second turn. Never retain GPS for retry.
      const signature = JSON.stringify([row.hoiThoaiId, fields])
      const id = retry.current?.signature === signature ? retry.current.id : crypto.randomUUID()
      retry.current = { signature, id }
      const result = await api<Reply>(`${endpoint}/${row.hoiThoaiId}/tin-nhan`, 'POST', {
        ...fields, ...location, maYeuCau: id,
      }, signal)
      if (signal.aborted) return
      const answer = assistantMessage(result)
      const user = { tinNhanAiId: -answer.tinNhanAiId, vai: 'USER', noiDung: question }
      setLog({ hoiThoai: row, tinNhan: [...messages, user, answer] })
      retry.current = null
      setDraft(''); setDays(''); setDeparture('')
    } catch (err) {
      if (signal.aborted) return
      setError(errorText(err))
      if (err instanceof ApiError && err.status === 409 && row) {
        retry.current = null
        reload(); history.reload()
      }
    } finally {
      request.current = null
      if (!signal.aborted) setPending('')
    }
  }

  return {
    chat, history, status, log, messages, archived, loading, loadError, reload, switchChat,
    title, setTitle, draft, setDraft, days, setDays, departure, setDeparture, personalize, setPersonalize,
    shareLocation, setShareLocation, locating, pending, busy, error, setError, canSend, send,
  }
}
