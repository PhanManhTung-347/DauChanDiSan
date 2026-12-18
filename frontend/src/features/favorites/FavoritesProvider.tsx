import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowRight, Heart, RotateCcw, X } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, errorText } from '../../shared/api'
import { useSession } from '../accounts/session'
import { FavoritesContext } from './favoritesContext'
import { favoriteKey } from './favoriteTypes'
import type { FavoriteKind, FavoriteRef } from './favoriteTypes'
import './favorites.css'

type ToastState = {
  id: number
  ownerId: number | null
  kind: 'saved' | 'removed' | 'error'
  text: string
  undoTarget?: { loai: FavoriteKind; id: number; label: string }
}

type SavedState = {
  ownerId: number | null
  keys: Set<string>
  loaded: boolean
}

const EMPTY_SET = new Set<string>()

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { profile } = useSession()
  const userId = profile?.nguoiDungId ?? null
  const navigate = useNavigate()
  const location = useLocation()

  const [savedState, setSavedState] = useState<SavedState>({
    ownerId: null,
    keys: EMPTY_SET,
    loaded: false,
  })
  const [pendingState, setPendingState] = useState<{ ownerId: number | null; keys: Set<string> }>({
    ownerId: null,
    keys: EMPTY_SET,
  })
  const [version, setVersion] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)
  const [toast, setToast] = useState<ToastState | null>(null)

  const toastTimer = useRef<number | undefined>(undefined)
  const activeUserRef = useRef<number | null>(userId)

  const savedKeys = userId !== null && savedState.ownerId === userId ? savedState.keys : EMPTY_SET
  const pendingKeys = userId !== null && pendingState.ownerId === userId ? pendingState.keys : EMPTY_SET
  const loading = userId !== null && (savedState.ownerId !== userId || !savedState.loaded)
  const activeToast = toast && toast.ownerId === userId ? toast : null

  const savedRef = useRef<Set<string>>(savedKeys)
  const pendingRef = useRef<Set<string>>(pendingKeys)

  useEffect(() => {
    activeUserRef.current = userId
    savedRef.current = savedKeys
    pendingRef.current = pendingKeys
  }, [userId, savedKeys, pendingKeys])

  const showToast = useCallback((ownerId: number | null, next: Omit<ToastState, 'id' | 'ownerId'>) => {
    window.clearTimeout(toastTimer.current)
    setToast({ ...next, ownerId, id: Date.now() })
    toastTimer.current = window.setTimeout(() => setToast(null), 5200)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  useEffect(() => {
    if (!userId) return
    const abort = new AbortController()
    api<FavoriteRef[]>('/yeu-thich/trang-thai', 'GET', undefined, abort.signal)
      .then(rows => {
        if (abort.signal.aborted || activeUserRef.current !== userId) return
        const next = new Set(rows.map(row => favoriteKey(row.loai, row.id)))
        savedRef.current = next
        setSavedState({ ownerId: userId, keys: next, loaded: true })
      })
      .catch(() => {
        if (!abort.signal.aborted && activeUserRef.current === userId) {
          savedRef.current = EMPTY_SET
          setSavedState({ ownerId: userId, keys: EMPTY_SET, loaded: true })
        }
      })
    return () => abort.abort()
  }, [userId, reloadTick])

  const reload = useCallback(() => {
    setReloadTick(n => n + 1)
  }, [])

  const applySave = useCallback(async (loai: FavoriteKind, id: number, label: string, wantSaved: boolean) => {
    const key = favoriteKey(loai, id)
    if (pendingRef.current.has(key)) return

    const owner = activeUserRef.current
    if (!owner) {
      const from = location.pathname + location.search + location.hash
      navigate('/dang-nhap', { state: { from } })
      return
    }

    const wasSaved = savedRef.current.has(key)
    const nextPending = new Set(pendingRef.current)
    nextPending.add(key)
    pendingRef.current = nextPending
    setPendingState({ ownerId: owner, keys: nextPending })

    const optimistic = new Set(savedRef.current)
    if (wantSaved) optimistic.add(key)
    else optimistic.delete(key)
    savedRef.current = optimistic
    setSavedState({ ownerId: owner, keys: optimistic, loaded: true })

    try {
      await api(`/yeu-thich/${loai}/${id}`, wantSaved ? 'PUT' : 'DELETE')
      if (activeUserRef.current !== owner) return
      setVersion(v => v + 1)
      if (wantSaved) {
        showToast(owner, { kind: 'saved', text: `Đã lưu “${label}” vào bộ sưu tập.` })
      } else {
        showToast(owner, {
          kind: 'removed',
          text: `Đã bỏ lưu “${label}”.`,
          undoTarget: { loai, id, label },
        })
      }
    } catch (error) {
      if (activeUserRef.current !== owner) return
      const reverted = new Set(savedRef.current)
      if (wasSaved) reverted.add(key)
      else reverted.delete(key)
      savedRef.current = reverted
      setSavedState({ ownerId: owner, keys: reverted, loaded: true })
      showToast(owner, { kind: 'error', text: errorText(error) })
    } finally {
      if (activeUserRef.current === owner) {
        const cleared = new Set(pendingRef.current)
        cleared.delete(key)
        pendingRef.current = cleared
        setPendingState({ ownerId: owner, keys: cleared })
      }
    }
  }, [location.hash, location.pathname, location.search, navigate, showToast])

  const toggle = useCallback(async (loai: FavoriteKind, id: number, label: string) => {
    const key = favoriteKey(loai, id)
    await applySave(loai, id, label, !savedRef.current.has(key))
  }, [applySave])

  const value = useMemo(() => ({
    isSaved: (loai: FavoriteKind, id: number) => savedKeys.has(favoriteKey(loai, id)),
    isPending: (loai: FavoriteKind, id: number) => pendingKeys.has(favoriteKey(loai, id)),
    toggle,
    totalCount: savedKeys.size,
    version,
    loading,
    reload,
  }), [savedKeys, pendingKeys, toggle, version, loading, reload])

  return (
    <FavoritesContext.Provider value={value}>
      {children}
      {activeToast && (
        <div
          key={activeToast.id}
          className={`fav-toast fav-toast-${activeToast.kind}`}
          role={activeToast.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          <span className="fav-toast-icon" aria-hidden="true">
            <Heart size={16} fill={activeToast.kind === 'saved' ? 'currentColor' : 'none'} />
          </span>
          <span className="fav-toast-text">{activeToast.text}</span>
          {activeToast.kind === 'saved' && location.pathname !== '/yeu-thich' && (
            <Link className="fav-toast-action" to="/yeu-thich" onClick={() => setToast(null)}>
              Xem bộ sưu tập <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
          {activeToast.kind === 'removed' && activeToast.undoTarget && (
            <button
              type="button"
              className="fav-toast-action"
              onClick={() => {
                const target = activeToast.undoTarget!
                setToast(null)
                void applySave(target.loai, target.id, target.label, true)
              }}
            >
              <RotateCcw size={14} aria-hidden="true" /> Hoàn tác
            </button>
          )}
          <button
            type="button"
            className="fav-toast-close"
            aria-label="Đóng thông báo"
            onClick={() => setToast(null)}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </FavoritesContext.Provider>
  )
}
