import { neon } from '@neondatabase/serverless'

interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>
  }
  DATABASE_URL?: string
  UPSTASH_REDIS_REST_URL?: string
  UPSTASH_REDIS_REST_TOKEN?: string
  GOOGLE_ROUTES_API_KEY?: string
  FAST2SMS_API_KEY?: string
  RESEND_API_KEY?: string
  PAY_API_URL?: string
  PAY_API_KEY?: string
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Neon-Connection-String',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: CORS_HEADERS })
}

async function parseJsonBody(request: Request): Promise<Record<string, any>> {
  try {
    return ((await request.json()) as Record<string, any>) || {}
  } catch {
    return {}
  }
}

async function handleNeonSql(request: Request, env: Env): Promise<Response> {
  try {
    const body = await parseJsonBody(request)
    const query = typeof body.query === 'string' ? body.query : ''
    const params = Array.isArray(body.params) ? body.params : []
    if (!query.trim()) {
      return jsonResponse({ error: 'Missing SQL query' }, 400)
    }
    if (!env.DATABASE_URL) {
      return jsonResponse({ error: 'DATABASE_URL environment variable is not configured' }, 500)
    }
    const sql = neon(env.DATABASE_URL)
    const rows = await sql.query(query, params)
    return jsonResponse({ rows }, 200)
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Database query failed' }, 500)
  }
}

async function upstashPipeline(env: Env, commands: unknown[][]) {
  const url = env.UPSTASH_REDIS_REST_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN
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

async function handleRedisLive(request: Request, env: Env): Promise<Response> {
  try {
    const body = await parseJsonBody(request)
    const action = String(body.action || '')

    if (action === 'setDriverLoc') {
      const driverId = String(body.driverId || '').trim()
      const lat = Number(body.lat)
      const lng = Number(body.lng)
      const isOnline = body.isOnline !== false
      if (!driverId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return jsonResponse({ ok: false, error: 'Invalid driverId/lat/lng' }, 400)
      }
      const payload = JSON.stringify({ lat, lng, isOnline, ts: new Date().toISOString() })
      const cmds: unknown[][] = [
        ['SET', `driver:loc:${driverId}`, payload, 'EX', '90'],
        isOnline ? ['SADD', 'drivers:online', driverId] : ['SREM', 'drivers:online', driverId],
      ]
      const out = await upstashPipeline(env, cmds)
      return jsonResponse({ ok: Boolean(out), fallback: !out }, 200)
    }

    if (action === 'getDriverLocs') {
      const ids: string[] = Array.isArray(body.driverIds)
        ? body.driverIds.map((id: unknown) => String(id || '').trim()).filter(Boolean)
        : []
      if (ids.length === 0) {
        return jsonResponse({ ok: true, locations: {} }, 200)
      }
      const keys = ids.map((id) => `driver:loc:${id}`)
      const out = await upstashPipeline(env, [['MGET', ...keys]])
      if (!out) {
        return jsonResponse({ ok: false, fallback: true, locations: {} }, 200)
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
      return jsonResponse({ ok: true, locations }, 200)
    }

    if (action === 'getCache') {
      const key = String(body.key || '').trim()
      if (!key) return jsonResponse({ ok: true, hit: false }, 200)
      const out = await upstashPipeline(env, [['GET', `cache:${key}`]])
      if (!out) return jsonResponse({ ok: false, fallback: true, hit: false }, 200)
      const raw = out[0]?.result
      if (typeof raw === 'string' && raw.length > 0) {
        try {
          return jsonResponse({ ok: true, hit: true, data: JSON.parse(raw) }, 200)
        } catch {
          // ignore
        }
      }
      return jsonResponse({ ok: true, hit: false }, 200)
    }

    if (action === 'setCache') {
      const key = String(body.key || '').trim()
      const ttl = Math.max(2, Math.min(300, Number(body.ttlSeconds) || 10))
      if (!key) return jsonResponse({ ok: false }, 200)
      const out = await upstashPipeline(env, [
        ['SET', `cache:${key}`, JSON.stringify(body.data ?? null), 'EX', String(ttl)],
      ])
      return jsonResponse({ ok: Boolean(out), fallback: !out }, 200)
    }

    if (action === 'delCache') {
      const keys: string[] = Array.isArray(body.keys)
        ? body.keys.map((k: unknown) => String(k || '').trim()).filter(Boolean)
        : body.key
          ? [String(body.key).trim()].filter(Boolean)
          : []
      if (keys.length === 0) return jsonResponse({ ok: true }, 200)
      const out = await upstashPipeline(env, [['DEL', ...keys.map((k) => `cache:${k}`)]])
      return jsonResponse({ ok: Boolean(out), fallback: !out }, 200)
    }

    return jsonResponse({ ok: false, error: 'Unsupported action' }, 400)
  } catch (err: any) {
    return jsonResponse({ ok: false, fallback: true, error: err?.message || 'Redis error' }, 200)
  }
}

async function handleRoutesEstimate(request: Request, env: Env): Promise<Response> {
  const apiKey = env.GOOGLE_ROUTES_API_KEY
  if (!apiKey) {
    return jsonResponse({ error: 'GOOGLE_ROUTES_API_KEY is not configured on the server' }, 500)
  }

  try {
    const body = await parseJsonBody(request)
    let origin = body.origin
    let destination = body.destination

    if (body.bookingId && body.calculationType) {
      if (!env.DATABASE_URL) {
        return jsonResponse({ error: 'DATABASE_URL is not configured on the server' }, 500)
      }
      const sql = neon(env.DATABASE_URL)
      const rows = await sql`
        SELECT id, driver_id, pickup_lat, pickup_lng, drop_lat, drop_lng
        FROM trips
        WHERE id::text = ${String(body.bookingId)} OR trip_no = ${String(body.bookingId)}
        LIMIT 1
      `
      if (!rows || rows.length === 0) {
        return jsonResponse({ error: 'Booking not found' }, 404)
      }

      const trip = rows[0]
      if (body.calculationType === 'driver_to_pickup') {
        if (typeof body.driverLatitude !== 'number' || typeof body.driverLongitude !== 'number') {
          return jsonResponse({ error: 'Valid driverLatitude and driverLongitude are required' }, 400)
        }
        if (trip.pickup_lat == null || trip.pickup_lng == null) {
          return jsonResponse({ error: 'Pickup coordinates are missing for this booking' }, 409)
        }
        origin = { latitude: body.driverLatitude, longitude: body.driverLongitude }
        destination = { latitude: Number(trip.pickup_lat), longitude: Number(trip.pickup_lng) }
      } else if (body.calculationType === 'pickup_to_drop') {
        if (trip.pickup_lat == null || trip.pickup_lng == null || trip.drop_lat == null || trip.drop_lng == null) {
          return jsonResponse({ error: 'Pickup or drop coordinates are missing for this booking' }, 409)
        }
        origin = { latitude: Number(trip.pickup_lat), longitude: Number(trip.pickup_lng) }
        destination = { latitude: Number(trip.drop_lat), longitude: Number(trip.drop_lng) }
      } else {
        return jsonResponse({ error: 'Invalid calculationType' }, 400)
      }
    }

    if (
      !origin ||
      !destination ||
      typeof origin.latitude !== 'number' ||
      typeof origin.longitude !== 'number' ||
      typeof destination.latitude !== 'number' ||
      typeof destination.longitude !== 'number'
    ) {
      return jsonResponse({ error: 'Valid origin and destination { latitude, longitude } are required' }, 400)
    }

    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.latitude, longitude: origin.longitude } } },
        destination: { location: { latLng: { latitude: destination.latitude, longitude: destination.longitude } } },
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        units: 'METRIC',
      }),
    })

    const data: any = await res.json()
    if (!res.ok) {
      return jsonResponse({ error: data?.error?.message || 'Google Routes API error' }, res.status)
    }

    const route = data?.routes?.[0]
    if (!route) {
      return jsonResponse({ error: 'No route found between the specified coordinates' }, 404)
    }

    const distanceMeters = Number(route.distanceMeters || 0)
    const durationSeconds = parseInt(String(route.duration || '0s').replace('s', ''), 10) || 0

    return jsonResponse(
      {
        distanceMeters,
        distanceKm: Number((distanceMeters / 1000).toFixed(2)),
        durationSeconds,
        durationMinutes: Math.max(1, Math.round(durationSeconds / 60)),
        provider: 'google_routes',
      },
      200
    )
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Route calculation failed' }, 500)
  }
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@')
  if (!domain) return email
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2)
  return `${visible}***@${domain}`
}

async function resolveDriverForOtp(
  sql: ReturnType<typeof neon>,
  rawIdentifier: string
): Promise<{ phone10: string; email: string; name: string } | null> {
  const trimmed = rawIdentifier.trim()
  if (!trimmed) return null

  const isEmail = trimmed.includes('@')
  const digits = trimmed.replace(/\D/g, '')
  const phone10 = digits.length > 10 ? digits.slice(-10) : digits

  if (!isEmail && phone10.length !== 10) return null

  const rows: any[] = isEmail
    ? await sql`
        SELECT d.name, d.phone,
               COALESCE(NULLIF(TRIM(d.email), ''), CASE WHEN u.email LIKE '%@glide.local' THEN '' ELSE NULLIF(TRIM(u.email), '') END, '') AS email
        FROM drivers d
        LEFT JOIN users u ON d.user_id = u.id
        WHERE LOWER(TRIM(COALESCE(NULLIF(d.email, ''), u.email, ''))) = ${trimmed.toLowerCase()}
        LIMIT 1
      `
    : await sql`
        SELECT d.name, d.phone,
               COALESCE(NULLIF(TRIM(d.email), ''), CASE WHEN u.email LIKE '%@glide.local' THEN '' ELSE NULLIF(TRIM(u.email), '') END, '') AS email
        FROM drivers d
        LEFT JOIN users u ON d.user_id = u.id
        WHERE RIGHT(REGEXP_REPLACE(d.phone, '[^0-9]', '', 'g'), 10) = ${phone10}
        LIMIT 1
      `

  if (!rows || rows.length === 0) return null
  const r = rows[0]
  const resolvedDigits = String(r.phone || '').replace(/\D/g, '')
  const resolvedPhone10 = resolvedDigits.length > 10 ? resolvedDigits.slice(-10) : resolvedDigits
  const resolvedEmail = String(r.email || '').trim().toLowerCase()
  return {
    phone10: resolvedPhone10 || phone10,
    email: resolvedEmail.endsWith('@glide.local') ? '' : resolvedEmail,
    name: String(r.name || 'Driver'),
  }
}

async function handleSendOtp(request: Request, env: Env): Promise<Response> {
  try {
    const body = await parseJsonBody(request)
    const rawIdentifier = String(body.identifier || body.email || body.phone || '').trim()
    if (!rawIdentifier) {
      return jsonResponse({ error: 'Please enter a valid 10-digit phone number or email ID' }, 400)
    }

    if (!env.DATABASE_URL || !env.RESEND_API_KEY) {
      return jsonResponse({ error: 'Server configuration missing (DATABASE_URL / RESEND_API_KEY)' }, 500)
    }

    const sql = neon(env.DATABASE_URL)
    const driver = await resolveDriverForOtp(sql, rawIdentifier)
    if (!driver) {
      return jsonResponse(
        { error: 'Driver account not found. Please contact your administrator.' },
        404
      )
    }
    if (!driver.email || !driver.email.includes('@')) {
      return jsonResponse(
        { error: 'No email ID linked to your account. Please contact Admin to add your email.' },
        400
      )
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000))
    await sql`
      CREATE TABLE IF NOT EXISTS driver_otps (
        phone TEXT PRIMARY KEY,
        otp TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      )
    `
    await sql`
      INSERT INTO driver_otps (phone, otp, expires_at)
      VALUES (${driver.phone10}, ${otp}, NOW() + INTERVAL '5 minutes')
      ON CONFLICT (phone) DO UPDATE SET otp = ${otp}, expires_at = NOW() + INTERVAL '5 minutes'
    `

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Glider Partner <otp@glidercabs.in>',
        to: [driver.email],
        subject: 'Your Glider Partner Login OTP',
        html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="margin:0 0 12px;color:#0b4f6c;">Glider Partner Login</h2>
          <p style="color:#334155;font-size:14px;">Hi ${driver.name},</p>
          <p style="color:#334155;font-size:14px;">Use this 6-digit OTP to sign in to the Glider Partner app:</p>
          <div style="margin:20px 0;padding:16px;background:#f8fafc;border-radius:8px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#0f172a;">${otp}</div>
          <p style="color:#64748b;font-size:12px;">This code expires in 5 minutes. Do not share it with anyone.</p>
        </div>`,
        text: `Hi ${driver.name}, your Glider Partner login OTP is ${otp}. It expires in 5 minutes.`,
      }),
    })

    const emailData: any = await emailRes.json().catch(() => ({}))
    if (!emailRes.ok) {
      return jsonResponse(
        { error: emailData?.message || 'Failed to send OTP email via Resend' },
        502
      )
    }

    return jsonResponse(
      { sent: true, maskedEmail: maskEmail(driver.email), phone: driver.phone10 },
      200
    )
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Internal error' }, 500)
  }
}

async function handleVerifyOtp(request: Request, env: Env): Promise<Response> {
  try {
    const body = await parseJsonBody(request)
    const rawIdentifier = String(body.identifier || body.email || body.phone || '').trim()
    const code = String(body.otp || '').trim()

    if (!rawIdentifier || code.length !== 6) {
      return jsonResponse({ verified: false, error: 'Invalid login ID or 6-digit OTP' }, 400)
    }

    if (!env.DATABASE_URL) {
      return jsonResponse({ verified: false, error: 'Server configuration missing' }, 500)
    }

    const sql = neon(env.DATABASE_URL)
    let phone10 = ''
    if (rawIdentifier.includes('@')) {
      const driver = await resolveDriverForOtp(sql, rawIdentifier)
      if (!driver) {
        return jsonResponse({ verified: false, error: 'Driver account not found.' }, 404)
      }
      phone10 = driver.phone10
    } else {
      const digits = rawIdentifier.replace(/\D/g, '')
      phone10 = digits.length > 10 ? digits.slice(-10) : digits
    }

    if (phone10.length !== 10) {
      return jsonResponse({ verified: false, error: 'Invalid phone or email' }, 400)
    }

    const rows = await sql`
      SELECT otp FROM driver_otps
      WHERE phone = ${phone10} AND otp = ${code} AND expires_at > NOW()
      LIMIT 1
    `
    if (rows.length === 0) {
      return jsonResponse({ verified: false, error: 'Incorrect or expired verification code.' }, 401)
    }

    await sql`DELETE FROM driver_otps WHERE phone = ${phone10}`
    return jsonResponse({ verified: true, phone: phone10 }, 200)
  } catch (err: any) {
    return jsonResponse({ verified: false, error: err?.message || 'Internal error' }, 500)
  }
}

const POST_ROUTES: Record<string, (req: Request, env: Env) => Promise<Response>> = {
  '/api/neon-sql': handleNeonSql,
  '/.netlify/functions/neon-sql': handleNeonSql,
  '/api/redis-live': handleRedisLive,
  '/.netlify/functions/redis-live': handleRedisLive,
  '/api/routes/estimate': handleRoutesEstimate,
  '/.netlify/functions/routes-estimate': handleRoutesEstimate,
  '/api/send-otp': handleSendOtp,
  '/.netlify/functions/send-otp': handleSendOtp,
  '/api/verify-otp': handleVerifyOtp,
  '/.netlify/functions/verify-otp': handleVerifyOtp,
}

async function handlePayProxy(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }
  const payBase = (env.PAY_API_URL || 'https://pay.glidercabs.in').replace(/\/$/, '')
  const targetPath = url.pathname.replace(/^\/api\/pay/, '/v1')
  const targetUrl = `${payBase}${targetPath}${url.search}`
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (env.PAY_API_KEY) headers['X-API-Key'] = env.PAY_API_KEY
  const idem = request.headers.get('Idempotency-Key')
  if (idem) headers['Idempotency-Key'] = idem

  const res = await fetch(targetUrl, {
    method: request.method,
    headers,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text(),
  })
  const text = await res.text()
  return new Response(text, { status: res.status, headers: CORS_HEADERS })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/pay/')) {
      return handlePayProxy(request, env, url)
    }
    const handler = POST_ROUTES[url.pathname]

    if (handler) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS })
      }
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, 405)
      }
      return handler(request, env)
    }

    return env.ASSETS.fetch(request)
  },
}
