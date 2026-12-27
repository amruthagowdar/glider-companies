import { QueryClient, keepPreviousData, dehydrate, hydrate } from '@tanstack/react-query'

const CACHE_KEY = 'glide_vendor_rq_cache_v1'
const MAX_CACHE_AGE_MS = 12 * 60 * 60_000

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 0, // Render cached data immediately, always fetch fresh data in background
      gcTime: 15 * 60_000, // keep inactive cache for 15 minutes
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      placeholderData: keepPreviousData,
    },
  },
})

try {
  const token = sessionStorage.getItem('accessToken') || localStorage.getItem('accessToken')
  const raw = localStorage.getItem(CACHE_KEY)
  if (token && raw) {
    const parsed = JSON.parse(raw)
    if (
      parsed &&
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt < MAX_CACHE_AGE_MS &&
      parsed.state
    ) {
      hydrate(queryClient, parsed.state)
    }
  }
} catch {
  localStorage.removeItem(CACHE_KEY)
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
queryClient.getQueryCache().subscribe(() => {
  if (!sessionStorage.getItem('accessToken') && !localStorage.getItem('accessToken')) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      const state = dehydrate(queryClient, {
        shouldDehydrateQuery: (q) => q.state.status === 'success',
      })
      const serialized = JSON.stringify({ savedAt: Date.now(), state })
      if (serialized.length <= 2_000_000) {
        localStorage.setItem(CACHE_KEY, serialized)
      }
    } catch {
      // Ignore storage quota errors safely
    }
  }, 400)
})
