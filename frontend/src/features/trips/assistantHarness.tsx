import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/newsreader/500.css'
import '@fontsource/newsreader/500-italic.css'
import '../../index.css'
import type { Profile } from '../../shared/types'
import { SessionContext } from '../accounts/session'
import AssistantPage from './AssistantPage'
import { FloatingAssistant } from './FloatingAssistant'

const profiles: Record<string, Profile | null> = {
  guest: null,
  member: {
    nguoiDungId: 101, firebaseUid: 'test-member', hoTen: 'Thành viên thử nghiệm',
    emailDaXacMinh: true, choPhepCaNhanHoa: true, vaiTro: ['THANH_VIEN'],
  },
  private: {
    nguoiDungId: 102, firebaseUid: 'test-private', hoTen: 'Không cá nhân hóa',
    emailDaXacMinh: true, choPhepCaNhanHoa: false, vaiTro: ['THANH_VIEN'],
  },
}

export function Harness() {
  const { search } = useLocation()
  const initial = new URLSearchParams(search).get('u') ?? 'member'
  const [user, setUser] = useState(initial)
  const profile = profiles[user] ?? null
  const session = {
    profile, loading: false,
    login: async () => profile!, loginGoogle: async () => profile!,
    logout: async () => setUser('guest'), refresh: async () => {},
  }
  return <SessionContext.Provider value={session}>
    <header className="site-header">
      <div className="header-inner">
        <nav aria-label="Điều hướng thử nghiệm" style={{ display: 'flex', gap: 14, paddingBlock: 12 }}>
          <Link to="/">Trang chủ</Link>
          <Link to="/tro-ly">Trợ lý</Link>
          <button type="button" onClick={() => setUser('member')}>User 101</button>
          <button type="button" onClick={() => setUser('private')}>User 102</button>
          <button type="button" onClick={() => setUser('guest')}>Khách</button>
        </nav>
      </div>
    </header>
    <main className="container page">
      <Routes>
        <Route path="/" element={<p>Nội dung công khai thử nghiệm.</p>} />
        <Route path="/tro-ly" element={profile ? <AssistantPage /> : <p>Cần đăng nhập.</p>} />
        <Route path="*" element={<p>Đích điều hướng thử nghiệm.</p>} />
      </Routes>
    </main>
    <FloatingAssistant key={profile?.nguoiDungId ?? 'guest'} authenticated={!!profile} />
  </SessionContext.Provider>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><Harness /></BrowserRouter></StrictMode>,
)
