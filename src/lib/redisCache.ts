const inFlight = new Map<string, Promise<any>>()

async function callRedisFn(body: Record<string, unknown>, timeoutMs = 800): Promise<any | null> {
  try {
    const controller = new AbortController()
    const tId = setTimeout(() => controller.abort(), timeoutMs)
    const res = await fetch('/.netlify/functions/redis-live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    clearTimeout(tId)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function redisGetCache<T>(key: string): Promise<T | null> {
  const res = await callRedisFn({ action: 'getCache', key }, 800)
  if (res?.ok && res?.hit && res.data !== undefined) {
    return res.data as T
  }
  return null
}

export function redisSetCache(key: string, data: unknown, ttlSeconds: number): void {
  void callRedisFn({ action: 'setCache', key, data, ttlSeconds }, 1500)
}

export function redisDelCache(keys: string[]): void {
  if (!keys.length) return
  void callRedisFn({ action: 'delCache', keys }, 1500)
}

export async function withRedisCache<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const existing = inFlight.get(key)
  if (existing) return existing as Promise<T>

  const task = (async () => {
    const cached = await redisGetCache<T>(key)
    if (cached !== null) return cached
    const fresh = await fetcher()
    redisSetCache(key, fresh, ttlSeconds)
    return fresh
  })()

  inFlight.set(key, task)
  try {
    return await task
  } finally {
    inFlight.delete(key)
  }
}
