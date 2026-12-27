const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

async function upstashPipeline(commands: unknown[][]) {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return null

  const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  })
  if (!res.ok) {
    throw new Error(`Upstash Redis HTTP ${res.status}`)
  }
  return (await res.json()) as Array<{ result?: unknown; error?: string }>
}

export async function handler(event: any) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' }
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Method not allowed' }),
    }
  }

  try {
    const body = event.body ? JSON.parse(event.body) : {}
    const action = String(body.action || '')

    if (action === 'setDriverLoc') {
      const driverId = String(body.driverId || '').trim()
      const lat = Number(body.lat)
      const lng = Number(body.lng)
      const isOnline = body.isOnline !== false
      if (!driverId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return {
          statusCode: 400,
          headers: CORS_HEADERS,
          body: JSON.stringify({ ok: false, error: 'Invalid driverId/lat/lng' }),
        }
      }
      const payload = JSON.stringify({
        lat,
        lng,
        isOnline,
        ts: new Date().toISOString(),
      })
      const cmds: unknown[][] = [
        ['SET', `driver:loc:${driverId}`, payload, 'EX', '90'],
        isOnline
          ? ['SADD', 'drivers:online', driverId]
          : ['SREM', 'drivers:online', driverId],
      ]
      const out = await upstashPipeline(cmds)
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ ok: Boolean(out), fallback: !out }),
      }
    }

    if (action === 'getDriverLocs') {
      const ids: string[] = Array.isArray(body.driverIds)
        ? body.driverIds.map((id: unknown) => String(id || '').trim()).filter(Boolean)
        : []
      if (ids.length === 0) {
        return {
          statusCode: 200,
          headers: CORS_HEADERS,
          body: JSON.stringify({ ok: true, locations: {} }),
        }
      }
      const keys = ids.map((id) => `driver:loc:${id}`)
      const out = await upstashPipeline([['MGET', ...keys]])
      if (!out) {
        return {
          statusCode: 200,
          headers: CORS_HEADERS,
          body: JSON.stringify({ ok: false, fallback: true, locations: {} }),
        }
      }
      const rawList = Array.isArray(out[0]?.result) ? (out[0].result as (string | null)[]) : []
      const locations: Record<string, any> = {}
      ids.forEach((id, idx) => {
        const raw = rawList[idx]
        if (raw) {
          try {
            locations[id] = JSON.parse(raw)
          } catch {
            // ignore malformed
          }
        }
      })
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ ok: true, locations }),
      }
    }

    if (action === 'getCache') {
      const key = String(body.key || '').trim()
      if (!key) {
        return {
          statusCode: 200,
          headers: CORS_HEADERS,
          body: JSON.stringify({ ok: true, hit: false }),
        }
      }
      const out = await upstashPipeline([['GET', `cache:${key}`]])
      if (!out) {
        return {
          statusCode: 200,
          headers: CORS_HEADERS,
          body: JSON.stringify({ ok: false, fallback: true, hit: false }),
        }
      }
      const raw = out[0]?.result
      if (typeof raw === 'string' && raw.length > 0) {
        try {
          return {
            statusCode: 200,
            headers: CORS_HEADERS,
            body: JSON.stringify({ ok: true, hit: true, data: JSON.parse(raw) }),
          }
        } catch {
          // ignore
        }
      }
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ ok: true, hit: false }),
      }
    }

    if (action === 'setCache') {
      const key = String(body.key || '').trim()
      const ttl = Math.max(2, Math.min(300, Number(body.ttlSeconds) || 10))
      if (!key) {
        return {
          statusCode: 200,
          headers: CORS_HEADERS,
          body: JSON.stringify({ ok: false }),
        }
      }
      const out = await upstashPipeline([
        ['SET', `cache:${key}`, JSON.stringify(body.data ?? null), 'EX', String(ttl)],
      ])
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ ok: Boolean(out), fallback: !out }),
      }
    }

    if (action === 'delCache') {
      const keys: string[] = Array.isArray(body.keys)
        ? body.keys.map((k: unknown) => String(k || '').trim()).filter(Boolean)
        : body.key
          ? [String(body.key).trim()].filter(Boolean)
          : []
      if (keys.length === 0) {
        return {
          statusCode: 200,
          headers: CORS_HEADERS,
          body: JSON.stringify({ ok: true }),
        }
      }
      const out = await upstashPipeline([['DEL', ...keys.map((k) => `cache:${k}`)]])
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ ok: Boolean(out), fallback: !out }),
      }
    }

    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: 'Unsupported action' }),
    }
  } catch (err: any) {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        fallback: true,
        error: err?.message || 'Redis error',
      }),
    }
  }
}
