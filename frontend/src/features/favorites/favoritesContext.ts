import { createContext, useContext } from 'react'
import type { FavoriteKind } from './favoriteTypes'

export type FavoritesContextValue = {
  isSaved: (loai: FavoriteKind, id: number) => boolean
  isPending: (loai: FavoriteKind, id: number) => boolean
  toggle: (loai: FavoriteKind, id: number, label: string) => Promise<void>
  totalCount: number
  version: number
  loading: boolean
  reload: () => void
}

export const FavoritesContext = createContext<FavoritesContextValue>({
  isSaved: () => false,
  isPending: () => false,
  toggle: async () => {},
  totalCount: 0,
  version: 0,
  loading: false,
  reload: () => {},
})

export function useFavorites() {
  return useContext(FavoritesContext)
}
