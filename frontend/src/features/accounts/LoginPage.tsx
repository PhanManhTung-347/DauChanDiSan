import { useState } from 'react'
import { ArrowRight, Compass } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth'
import { auth, useSession } from './session'
import { useAction } from '../../shared/hooks'
import { Feedback } from '../../shared/ui'
import type { Profile } from '../../shared/types'

function landing(p: Profile) {
  if (p.vaiTro.includes('QUAN_TRI')) return '/quan-tri'
  if (p.vaiTro.includes('KIEM_DUYET_VAN_HOA')) return '/kiem-duyet'
  if (p.vaiTro.includes('DOI_TAC')) return '/doi-tac'
  return '/tai-khoan'
}
const errors: Record<string,string> = {
  'auth/invalid-credential':'Email hoặc mật khẩu chưa đúng.', 'auth/invalid-email':'Địa chỉ email chưa hợp lệ.',
  'auth/email-already-in-use':'Email đã có tài khoản. Hãy đăng nhập hoặc đặt lại mật khẩu.',
  'auth/weak-password':'Mật khẩu chưa đáp ứng chính sách của Firebase.',
  'auth/too-many-requests':'Đã thử quá nhiều lần. Hãy chờ rồi thử lại.', 'auth/network-request-failed':'Không kết nối được Firebase. Kiểm tra mạng rồi thử lại.',
  'auth/popup-closed-by-user':'Cửa sổ Google đã đóng trước khi đăng nhập.', 'auth/popup-blocked':'Trình duyệt đã chặn cửa sổ đăng nhập Google.',
  'auth/unauthorized-domain':'Tên miền chưa được cho phép trong Firebase.', 'auth/operation-not-allowed':'Phương thức đăng nhập này chưa được bật trong Firebase.',
  'auth/account-exists-with-different-credential':'Hãy dùng phương thức đã đăng ký cho email này.',
}
async function friendly<T>(fn:()=>Promise<T>) {
  try { return await fn() } catch(e) {
    if (e && typeof e==='object' && 'code' in e && typeof e.code==='string') throw new Error(errors[e.code] || `Firebase chưa xử lý được yêu cầu (${e.code}).`)
    throw e
  }
}
export function LoginPage() {
  const { profile, login, loginGoogle } = useSession()
  const loc=useLocation(), navigate=useNavigate(), action=useAction()
  const register=loc.pathname==='/dang-ky'
  const [mode,setMode]=useState<'login'|'reset'|'resend'>('login')
  const [email,setEmail]=useState(''), [name,setName]=useState(''), [password,setPassword]=useState('')
  const [sent,setSent]=useState(false)
  const raw=(loc.state as { from?:string } | null)?.from
  const from=raw?.startsWith('/') && !raw.startsWith('//') ? raw : undefined
  const finish=(p:Profile)=>navigate(from||landing(p),{replace:true})
  if(profile) return <section className="surface"><h1>Bạn đang đăng nhập</h1><Link to={from||landing(profile)}>Tiếp tục</Link></section>
  return <div className="login-layout">
    <div className="login-intro"><Compass size={48} strokeWidth={1.2}/><p className="eyebrow">HỘ CHIẾU DI SẢN</p><h1>Mỗi chuyến đi,<br/><em>một trang mới.</em></h1><p>Lưu dấu chân, giữ khoảnh khắc và góp thêm câu chuyện cho di sản Việt Nam.</p></div>
    <section className="surface login-box"><p className="eyebrow">TÀI KHOẢN THÀNH VIÊN</p><h2>{sent?'Kiểm tra hộp thư':register?'Tạo tài khoản':mode==='reset'?'Đặt lại mật khẩu':mode==='resend'?'Gửi lại thư xác minh':'Chào mừng trở lại'}</h2>
      {sent ? <><p>Mở thư Firebase gửi tới <strong>{email.trim()}</strong>, nhấn liên kết rồi quay lại đăng nhập. Kiểm tra cả thư rác.</p><Link className="button primary" to="/dang-nhap" state={loc.state} onClick={()=>{setSent(false);setMode('login')}}>Về đăng nhập</Link></> : auth ? <>
        {mode==='login' && <><button className="button outline google-login" disabled={action.busy} onClick={()=>void action.run(async()=>finish(await friendly(loginGoogle)), '')}><span aria-hidden="true">G</span> Tiếp tục với Google</button><div className="auth-divider">hoặc dùng email</div></>}
        <form className="form-stack" onSubmit={e=>{e.preventDefault(); void action.run(()=>friendly(async()=>{
          if(!auth) throw new Error('Chưa cấu hình Firebase.')
          const address=email.trim()
          if(register) {
            if(!name.trim()) throw new Error('Nhập họ tên trước khi đăng ký.')
            const {user}=await createUserWithEmailAndPassword(auth,address,password)
            try { await updateProfile(user,{displayName:name.trim()}); await sendEmailVerification(user) }
            catch { throw new Error('Tài khoản đã được tạo nhưng chưa gửi được thư xác minh. Chọn Gửi lại thư xác minh ở trang đăng nhập.') }
            finally { await signOut(auth); setPassword('') }
            setSent(true); return
          }
          if(mode==='reset') { await sendPasswordResetEmail(auth,address); setSent(true); return }
          if(mode==='resend') {
            const {user}=await signInWithEmailAndPassword(auth,address,password)
            if(user.emailVerified) { finish(await login(address,password));return }
            try { await sendEmailVerification(user) } finally { await signOut(auth); setPassword('') }
            setSent(true); return
          }
          finish(await login(address,password))
        }),'')}}>
          {register && <><p>Tạo danh tính thật trong Firebase của dự án. Nếu đã có tài khoản, hãy đăng nhập thay vì tạo mới.</p><label>Họ và tên<input required autoComplete="name" value={name} onChange={e=>setName(e.target.value)} maxLength={120}/></label></>}
          <label>Email<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254}/></label>
          {mode!=='reset' && <label>Mật khẩu<input required type="password" minLength={register?8:6} maxLength={128} autoComplete={register?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></label>}
          <button className="button primary" disabled={action.busy}>{action.busy?'Đang xử lý…':register?'Tạo tài khoản & gửi thư xác minh':mode==='reset'?'Gửi liên kết đặt lại':mode==='resend'?'Gửi lại thư xác minh':'Đăng nhập'} <ArrowRight size={16}/></button>
          {!register && <div className="inline">{mode==='login'?<><button type="button" className="text-link" onClick={()=>setMode('reset')}>Quên mật khẩu?</button><button type="button" className="text-link" onClick={()=>setMode('resend')}>Gửi lại thư xác minh</button></>:<button type="button" className="text-link" onClick={()=>setMode('login')}>Về đăng nhập</button>}</div>}
        </form><p className="auth-switch">{register?'Đã có tài khoản?':'Bạn mới đến?'} <Link className="text-link" state={loc.state} to={register?'/dang-nhap':'/dang-ky'}>{register?'Đăng nhập':'Tạo tài khoản'}</Link></p>
      </> : <p>Cần cấu hình Firebase cho website này.</p>}
      <Feedback error={action.error} message={action.message}/>
    </section></div>
}
