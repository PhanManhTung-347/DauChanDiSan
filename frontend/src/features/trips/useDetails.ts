import { useEffect, useState } from 'react'
import { api } from '../../shared/api'

// Tải từng nhóm nhỏ, giữ các kết quả đã tải được khi một mục gặp lỗi.
export function useDetails<T>(paths: string[]) {
  const key = paths.join('|')
  const [version, setVersion] = useState(0)
  const [state, setState] = useState<{ key: string; rows: T[]; partial: boolean }>()
  useEffect(() => {
    if (!key) return
    const abort = new AbortController()
    const urls = key.split('|')
    void (async () => {
      const rows: T[] = []
      let partial = false
      for (let start = 0; start < urls.length && !abort.signal.aborted; start += 6) {
        const batch = await Promise.allSettled(urls.slice(start, start + 6)
          .map(path => api<T>(path, 'GET', undefined, abort.signal)))
        for (const result of batch) {
          if (result.status === 'fulfilled') rows.push(result.value)
          else partial = true
        }
      }
      if (!abort.signal.aborted) setState({ key, rows, partial })
    })()
    return () => abort.abort()
  }, [key, version])
  return {
    rows: key && key === state?.key ? state.rows : undefined,
    loading: !!key && key !== state?.key,
    error: key && key === state?.key && state.partial ? 'Một số mục chưa tải được.' : undefined,
    reload: () => setVersion(value => value + 1),
  }
}
