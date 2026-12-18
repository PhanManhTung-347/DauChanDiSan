import { useState } from 'react'
import { Heart } from 'lucide-react'
import { useFavorites } from './favoritesContext'
import type { FavoriteKind } from './favoriteTypes'

type Props = {
  loai: FavoriteKind
  id: number
  label: string
  variant?: 'icon' | 'pill'
  className?: string
}

export function FavoriteButton({ loai, id, label, variant = 'icon', className = '' }: Props) {
  const { isSaved, isPending, toggle } = useFavorites()
  const [burst, setBurst] = useState(false)
  const saved = isSaved(loai, id)
  const pending = isPending(loai, id)

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (pending) return
    if (!saved) {
      setBurst(true)
      window.setTimeout(() => setBurst(false), 420)
    }
    void toggle(loai, id, label)
  }

  const ariaLabel = saved ? `Bỏ lưu ${label} khỏi bộ sưu tập` : `Lưu ${label} vào bộ sưu tập`

  if (variant === 'pill') {
    return (
      <button
        type="button"
        className={`button outline fav-pill${saved ? ' is-saved' : ''}${burst ? ' is-burst' : ''}${className ? ' ' + className : ''}`}
        aria-pressed={saved}
        aria-label={ariaLabel}
        disabled={pending}
        onClick={handleClick}
      >
        <Heart size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
        <span>{saved ? 'Đã lưu yêu thích' : 'Lưu yêu thích'}</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      className={`fav-heart-btn${saved ? ' is-saved' : ''}${burst ? ' is-burst' : ''}${className ? ' ' + className : ''}`}
      aria-pressed={saved}
      aria-label={ariaLabel}
      title={saved ? 'Bỏ lưu yêu thích' : 'Lưu vào bộ sưu tập'}
      disabled={pending}
      onClick={handleClick}
    >
      <Heart size={18} fill={saved ? 'currentColor' : 'none'} strokeWidth={1.9} aria-hidden="true" />
    </button>
  )
}
