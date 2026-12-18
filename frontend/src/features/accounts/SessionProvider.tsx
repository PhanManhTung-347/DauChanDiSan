import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import type { ReactNode } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth'
import { api, setCredential } from '../../shared/api'
import type { Profile } from '../../shared/types'
import { auth, SessionContext } from './session'

let pending: { uid: string; request: Promise<Profile> } | undefined
function sync(user: User) {
  setCredential(user)
  if (pending?.uid === user.uid) return pending.request
  const request = api<Profile>('/tai-khoan/dong-bo', 'POST').finally(() => {
    if (pending?.request === request) pending = undefined
  })
  pending = { uid: user.uid, request }
  return request
}
export function SessionProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(!!auth)
  useEffect(() => {
    if (!auth) return
    let alive = true
    const stop = onAuthStateChanged(auth, user => {
      if (!user?.emailVerified) { setCredential(null); setProfile(null); setLoading(false); return }
      sync(user).then(p => { if (alive && auth?.currentUser?.uid === user.uid) setProfile(p) })
        .catch(() => { if (alive && auth?.currentUser?.uid === user.uid) setProfile(null) })
        .finally(() => { if (alive && auth?.currentUser?.uid === user.uid) setLoading(false) })
    })
    return () => { alive = false; stop() }
  }, [])
  return <SessionContext.Provider value={{profile, loading,
    async login(email, password) {
      if (!auth) throw new Error('Chưa cấu hình Firebase cho website.')
      const { user } = await signInWithEmailAndPassword(auth, email, password)
      if (!user.emailVerified) { await signOut(auth); throw new Error('Email chưa xác minh. Mở liên kết trong email hoặc chọn “Gửi lại thư xác minh”.') }
      const current = await sync(user); setProfile(current); return current
    },
    async loginGoogle() {
      if (!auth) throw new Error('Chưa cấu hình Firebase cho website.')
      const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: 'select_account' })
      const { user } = await signInWithPopup(auth, provider)
      const current = await sync(user); setProfile(current); return current
    },
    async logout() { if (auth?.currentUser) await signOut(auth); setCredential(null); setProfile(null) },
    async refresh() { setProfile(await api<Profile>('/tai-khoan/toi')) },
  }}>{children}</SessionContext.Provider>
}
