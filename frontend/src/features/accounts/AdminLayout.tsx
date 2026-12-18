import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Bot, Building2, ChevronRight, Compass, Files, LayoutDashboard, ListChecks, LogOut, Menu, ShieldCheck, Tags, UsersRound, Utensils, X } from 'lucide-react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useSession } from './session'
import { Avatar } from './Avatar'
import './admin-shell.css'
import './admin-panels.css'
import './admin-management.css'

const groups = [
  { label: 'TỔNG QUAN', items: [
    { to: '/quan-tri', name: 'Bảng điều hành', icon: LayoutDashboard, description: 'Toàn cảnh hoạt động của hệ thống di sản.' },
  ] },
  { label: 'QUẢN LÝ HỆ THỐNG', items: [
    { to: '/quan-tri/tai-khoan', name: 'Tài khoản & phân quyền', icon: UsersRound, description: 'Quản lý truy cập và vai trò của thành viên.' },
    { to: '/quan-tri/doi-tac', name: 'Hồ sơ đối tác', icon: Files, description: 'Xét duyệt đề nghị hợp tác của đơn vị địa phương.' },
    { to: '/quan-tri/don-vi', name: 'Đơn vị & thành viên', icon: Building2, description: 'Kết nối đối tác và phân công người phụ trách.' },
    { to: '/quan-tri/dich-vu', name: 'Dịch vụ du lịch', icon: Utensils, description: 'Cập nhật danh bạ lưu trú, ẩm thực và bảng giá.' },
  ] },
  { label: 'NỘI DUNG & CỘNG ĐỒNG', items: [
    { to: '/quan-tri/danh-muc', name: 'Danh mục di sản', icon: Tags, description: 'Tỉnh thành, loại di sản và chủ đề.' },
    { to: '/quan-tri/noi-dung', name: 'Quản trị nội dung', icon: Compass, description: 'Quản lý nội dung công khai và đánh giá cộng đồng.' },
    { to: '/quan-tri/nhiem-vu', name: 'Nhiệm vụ & huy hiệu', icon: ListChecks, description: 'Biên soạn nhiệm vụ khám phá và kiến thức di sản.' },
    { to: '/quan-tri/ai', name: 'Trợ lý AI', icon: Bot, description: 'Quản lý câu hỏi, nguồn dữ liệu và chất lượng trả lời.' },
  ] },
]

export function AdminLayout() {
  const { profile, logout } = useSession()
  const location = useLocation()
  const [openAt, setOpenAt] = useState<string>()
  const open = openAt === location.key
  const toggle = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const path = location.pathname.toLowerCase().replace(/\/+$/, '')
  const current = groups.flatMap(g => g.items).find(item => item.to === path) ?? groups[0].items[0]

  function closeMenu() {
    setOpenAt(undefined)
    requestAnimationFrame(() => toggle.current?.focus())
  }
  useEffect(() => {
    if (!open) return
    const initial = panel.current?.querySelector<HTMLElement>('a[aria-current="page"]') ?? panel.current?.querySelector<HTMLButtonElement>('.admin-nav-close')
    initial?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const breakpoint = window.matchMedia('(max-width:850px)')
    const resized = () => { if (!breakpoint.matches) setOpenAt(undefined) }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { closeMenu(); return }
      if (event.key !== 'Tab') return
      const controls = panel.current?.querySelectorAll<HTMLElement>('a[href],button')
      if (!controls?.length) return
      const first = controls[0], last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    breakpoint.addEventListener('change', resized)
    window.addEventListener('keydown', handleKey)
    return () => { document.body.style.overflow = overflow; breakpoint.removeEventListener('change', resized); window.removeEventListener('keydown', handleKey) }
  }, [open])

  return <div className="admin-shell">
    <a href="#admin-work-content" className="admin-skip" inert={open}>Đến nội dung chính</a>
    <aside ref={panel} className={`admin-sidebar${open ? ' is-open' : ''}`} role={open ? 'dialog' : undefined} aria-modal={open ? true : undefined} aria-label="Điều hướng quản trị" id="admin-navigation">
      <Link className="admin-brand" to="/quan-tri"><span><Compass size={25} strokeWidth={1.5} /></span><div><strong>Dấu Chân Di Sản</strong><small>QUẢN TRỊ HỆ THỐNG</small></div></Link>
      <button type="button" className="admin-nav-close" onClick={closeMenu} aria-label="Đóng điều hướng"><X size={20}/></button>
      <nav>{groups.map(group => <div className="admin-nav-group" key={group.label}><p>{group.label}</p>{group.items.map(({ to, name, icon: Icon }) =>
        <Link key={to} to={to} aria-current={to === path ? 'page' : undefined} className={to === path ? 'active' : undefined} onClick={() => { if (open) closeMenu() }}><Icon size={18} /><span>{name}</span><ChevronRight size={13} className="admin-nav-arrow" /></Link>)}</div>)}</nav>
      <div className="admin-side-bottom"><Link className="admin-culture-link" to="/kiem-duyet"><ShieldCheck size={21}/><span><strong>Không gian kiểm duyệt</strong><small>Đóng góp & tư liệu cộng đồng</small></span><ArrowUpRight size={16}/></Link>
        <Link className="admin-return" to="/"><ArrowLeft size={16}/> Về trang công khai</Link>
        <div className="admin-side-profile"><Avatar path={profile?.anhDaiDienPath} name={profile?.hoTen ?? 'Quản trị viên'}/><div><strong>{profile?.hoTen ?? 'Quản trị viên'}</strong><small>Quản trị hệ thống</small></div><ShieldCheck size={16}/></div>
      </div>
    </aside>
    {open && <button type="button" className="admin-nav-scrim" onClick={closeMenu} aria-label="Đóng điều hướng quản trị"/>}
    <div className="admin-main-column" inert={open}>
      <header className="admin-topbar">
        <div className="admin-breadcrumb"><button ref={toggle} type="button" className="admin-nav-toggle" aria-label="Mở điều hướng quản trị" aria-controls="admin-navigation" aria-expanded={open} onClick={() => setOpenAt(open ? undefined : location.key)}><Menu size={21}/></button><span>Không gian quản trị</span><ChevronRight size={14}/><strong>{current.name}</strong></div>
        <div className="admin-top-actions"><Link to="/" className="admin-public-link">Xem website <ArrowUpRight size={14}/></Link><Link to="/tai-khoan" className="admin-account-link" aria-label="Hồ sơ của tôi"><Avatar path={profile?.anhDaiDienPath} name={profile?.hoTen ?? 'Quản trị viên'}/><span>{profile?.hoTen ?? 'Hồ sơ quản trị'}</span></Link><button type="button" className="admin-logout" aria-label="Đăng xuất" title="Đăng xuất" onClick={() => void logout()}><LogOut size={17}/></button></div>
      </header>
      <div className="admin-work-content" id="admin-work-content" tabIndex={-1}>
        <Outlet/>
        <footer className="admin-footer"><span>Dấu Chân Di Sản <span aria-hidden="true">/</span> Không gian quản trị</span><span><ShieldCheck size={13}/> Truy cập theo phân quyền</span></footer>
      </div>
    </div>
  </div>
}
