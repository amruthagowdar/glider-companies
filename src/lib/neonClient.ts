import { neon } from '@neondatabase/serverless'
import type { Trip, Driver, Vehicle, DashboardData, Wallet, WalletTransaction, ServiceType, TripStatus } from '../types'
import { COMPANY_LOCATION_STORAGE_KEY, getSavedCompanyLocation, type SavedCompanyLocation } from './routing'
import { withRedisCache, redisDelCache } from './redisCache'

const NEON_CONNECTION_STRING = import.meta.env.VITE_DATABASE_URL || ''

export const ATHARVA_COMPANY_ID = '36d01e54-22de-487f-9cf6-7ead893c87f2'
export const ATHARVA_VENDOR_ID = '3ce8e980-7ae4-4678-acae-04e2628ae0ce'
export const ATHARVA_WALLET_ID = '6d8d3885-a461-40f1-8353-8d285488dd1e'

const directSql = NEON_CONNECTION_STRING ? neon(NEON_CONNECTION_STRING) : null

async function sql(strings: TemplateStringsArray, ...values: any[]): Promise<any[]> {
  let query = strings[0] || ''
  for (let i = 0; i < values.length; i++) {
    query += `$${i + 1}${strings[i + 1] || ''}`
  }
  const res = await fetch('/.netlify/functions/neon-sql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, params: values }),
  })
  if (res.status === 404 && directSql) {
    return (await directSql(strings, ...values)) as any[]
  }
  const payload = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(payload?.error || `Database HTTP ${res.status}`)
  }
  return Array.isArray(payload?.rows) ? payload.rows : []
}

function getStoredTenant(): { companyId: string; vendorId: string; walletId: string } {
  try {
    const raw = sessionStorage.getItem('user')
    if (raw) {
      const u = JSON.parse(raw)
      if (u?.companyId && String(u.companyId).length > 10 && u.companyId !== 'cmp_atharva_travels') {
        return {
          companyId: String(u.companyId),
          vendorId: String(u.vendorId || u.companyId),
          walletId: String(u.walletId || u.vendorId || u.companyId),
        }
      }
    }
  } catch {}
  return {
    companyId: ATHARVA_COMPANY_ID,
    vendorId: ATHARVA_VENDOR_ID,
    walletId: ATHARVA_WALLET_ID,
  }
}

export function getActiveCompanyId(): string {
  return getStoredTenant().companyId
}

export function getActiveVendorId(): string {
  return getStoredTenant().vendorId
}

export function getActiveWalletId(): string {
  return getStoredTenant().walletId
}

function sha256Fallback(ascii: string): string {
  const bytes = new TextEncoder().encode(ascii)
  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]
  const bitLen = bytes.length * 8
  const withOne = bytes.length + 1
  const padLen = withOne % 64 <= 56 ? 56 - (withOne % 64) : 120 - (withOne % 64)
  const padded = new Uint8Array(withOne + padLen + 8)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 4, bitLen >>> 0, false)
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000) >>> 0, false)

  const w = new Uint32Array(64)
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n))
  for (let i = 0; i < padded.length; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false)
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(7, w[j - 15]) ^ rotr(18, w[j - 15]) ^ (w[j - 15] >>> 3)
      const s1 = rotr(17, w[j - 2]) ^ rotr(19, w[j - 2]) ^ (w[j - 2] >>> 10)
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (hh + S1 + ch + k[j] + w[j]) >>> 0
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) >>> 0
      hh = g; g = f; f = e; e = (d + temp1) >>> 0
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0
  }
  return h.map((v) => v.toString(16).padStart(8, '0')).join('')
}

async function hashVendorPortalPassword(email: string, password: string): Promise<string> {
  const input = `${email.trim().toLowerCase()}::${password}`
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle?.digest) {
    const data = new TextEncoder().encode(input)
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  return sha256Fallback(input)
}

let portalPasswordColEnsured = false

export async function authenticateVendorFromNeon(email: string, password: string) {
  const cleanEmail = email.trim().toLowerCase()

  // Strictly revoke legacy Atharva/vendor admin logins on Company Portal
  if (
    cleanEmail === 'harish@atharvatravels.com' ||
    cleanEmail === 'admin@atharvatravels.com'
  ) {
    throw new Error('Invalid email or password.')
  }

  if (!portalPasswordColEnsured) {
    try {
      await sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS portal_password_hash TEXT`
      await sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS garage_to_garage_enabled BOOLEAN DEFAULT false`
      portalPasswordColEnsured = true
    } catch {}
  }

  const rows = await sql`
    SELECT id, name, code, email, phone, is_active, portal_password_hash,
           COALESCE(garage_to_garage_enabled, false) AS garage_to_garage_enabled
    FROM companies
    WHERE lower(email) = ${cleanEmail}
      AND coalesce(is_archived, false) = false
    LIMIT 1
  `
  const comp: any = rows[0]
  if (!comp) {
    throw new Error('Invalid email or password.')
  }
  if (!comp.is_active) {
    throw new Error('Vendor account is currently inactive. Contact Admin.')
  }
  if (!comp.portal_password_hash) {
    throw new Error('Portal password not set yet. Ask Admin to set a password in Edit Vendor.')
  }
  const enteredHash = await hashVendorPortalPassword(cleanEmail, password)
  if (enteredHash !== comp.portal_password_hash) {
    throw new Error('Invalid email or password.')
  }

  // Ensure vendors row & wallet row exist for this company
  let vendorId = String(comp.id)
  try {
    const vRows = await sql`SELECT id FROM vendors WHERE company_id = ${comp.id} LIMIT 1`
    if (vRows[0]?.id) {
      vendorId = String(vRows[0].id)
    } else {
      const inserted = await sql`
        INSERT INTO vendors (company_id, is_active) VALUES (${comp.id}, true) RETURNING id
      `.catch(() => [])
      if (inserted[0]?.id) vendorId = String(inserted[0].id)
    }
  } catch {}

  let walletId = vendorId
  try {
    const wRows = await sql`
      SELECT id FROM wallets
      WHERE entity_id = ${vendorId} OR entity_id = ${comp.id}
      ORDER BY updated_at DESC LIMIT 1
    `
    if (wRows[0]?.id) {
      walletId = String(wRows[0].id)
    } else {
      const createdW = await sql`
        INSERT INTO wallets (entity_id, entity_type, balance)
        VALUES (${vendorId}, 'VENDOR', 0)
        RETURNING id
      `.catch(() => [])
      if (createdW[0]?.id) walletId = String(createdW[0].id)
    }
  } catch {}

  return {
    id: `usr_${comp.id}`,
    name: String(comp.name),
    email: String(comp.email),
    phone: String(comp.phone || ''),
    role: 'VENDOR_ADMIN' as const,
    companyId: String(comp.id),
    vendorId,
    walletId,
    companyName: String(comp.name),
    garageToGarageEnabled: comp.garage_to_garage_enabled === true,
  }
}

// =========================================================================
// 1. TRIPS MANAGEMENT (NEON DB)
// =========================================================================

export interface OnlineDriverLocation {
  id: string
  name: string
  phone: string
  lat: number | null
  lng: number | null
  lastLocationAt: string | null
}

export async function fetchOnlineDriversFromNeon(): Promise<OnlineDriverLocation[]> {
  try {
    const rows = await sql`
      SELECT id, name, phone, current_lat, current_lng, last_location_at
      FROM drivers
      WHERE is_active = true
        AND current_lat IS NOT NULL
        AND current_lng IS NOT NULL
        AND last_location_at >= NOW() - INTERVAL '45 seconds'
      ORDER BY last_location_at DESC NULLS LAST
    `
    let list: OnlineDriverLocation[] = rows.map((r: any) => ({
      id: String(r.id),
      name: String(r.name || 'Driver'),
      phone: String(r.phone || ''),
      lat: r.current_lat != null ? Number(r.current_lat) : null,
      lng: r.current_lng != null ? Number(r.current_lng) : null,
      lastLocationAt: r.last_location_at ? String(r.last_location_at) : null,
    }))
    if (list.length > 0) {
      try {
        const controller = new AbortController()
        const tId = setTimeout(() => controller.abort(), 900)
        const rRes = await fetch('/.netlify/functions/redis-live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'getDriverLocs',
            driverIds: list.map((d) => d.id),
          }),
          signal: controller.signal,
        })
        clearTimeout(tId)
        if (rRes.ok) {
          const rJson = await rRes.json()
          const locs = rJson?.locations || {}
          list = list.map((d) => {
            const loc = locs[d.id]
            if (loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng))) {
              return {
                ...d,
                lat: Number(loc.lat),
                lng: Number(loc.lng),
                lastLocationAt: loc.ts ? String(loc.ts) : d.lastLocationAt,
              }
            }
            return d
          })
        }
      } catch {
        // keep Neon coordinates on timeout
      }
    }
    return list
  } catch {
    return []
  }
}

async function ensureTripTimelineColumns(): Promise<void> {
  // Timeline columns already exist in NeonDB; avoid runtime ALTER TABLE locks on reads.
  return
}

function mapTripRow(r: any): Trip {
  let dateStr = ''
  if (r.scheduled_date instanceof Date) {
    dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      r.scheduled_date
    )
  } else if (typeof r.scheduled_date === 'string') {
    dateStr = /^\d{4}-\d{2}-\d{2}$/.test(r.scheduled_date.trim())
      ? r.scheduled_date.trim()
      : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
          new Date(r.scheduled_date)
        )
  }

  const timeStr = String(r.scheduled_time || '10:00:00').slice(0, 5)

  let status = (r.trip_status || 'CONFIRMED').toUpperCase()
  if (status === 'SCHEDULED') status = 'CONFIRMED'
  if (status === 'CONFIRMED' && r.trip_no && String(r.trip_no).startsWith('ETS-') && !r.driver_id) {
    status = 'TRIP_CREATED'
  }

  let serviceType: ServiceType = 'RAC'
  if (r.service_type === 'ETS' || (r.trip_no && String(r.trip_no).startsWith('ETS-'))) {
    serviceType = 'ETS'
  } else if (r.service_type) {
    serviceType = r.service_type as ServiceType
  }

  const amount = r.trip_amount != null ? Number(r.trip_amount) : 0
  const commissionRate = Number(r.commission_rate) || 0.15
  const commissionAmount = r.commission_amount != null ? Number(r.commission_amount) : Math.round(amount * commissionRate)
  const driverPayable = r.driver_payable != null ? Number(r.driver_payable) : amount - commissionAmount

  let statusTimeline = r.status_timeline
  if (typeof statusTimeline === 'string') {
    try {
      statusTimeline = JSON.parse(statusTimeline)
    } catch {
      statusTimeline = undefined
    }
  }

  const toIso = (val: any) => (val ? new Date(val).toISOString() : undefined)

  return {
    id: String(r.id),
    tripNo: String(r.trip_no || `TRP-${Math.floor(100000 + Math.random() * 900000)}`),
    serviceType,
    passengerName: r.passenger_name || 'Passenger',
    passengerPhone: r.passenger_phone || '',
    pickup: r.pickup || '',
    drop: r.drop || '',
    pickupLat: r.pickup_lat != null ? Number(r.pickup_lat) : undefined,
    pickupLng: r.pickup_lng != null ? Number(r.pickup_lng) : undefined,
    dropLat: r.drop_lat != null ? Number(r.drop_lat) : undefined,
    dropLng: r.drop_lng != null ? Number(r.drop_lng) : undefined,
    scheduledDate: dateStr || new Date().toISOString().split('T')[0],
    scheduledTime: timeStr,
    driverId: r.driver_id ? String(r.driver_id) : undefined,
    driverName: r.driver_name || (r.driver_id ? 'Assigned Driver' : 'Unassigned'),
    driverPhone: r.driver_phone ? String(r.driver_phone) : undefined,
    driverLat: r.driver_lat != null ? Number(r.driver_lat) : undefined,
    driverLng: r.driver_lng != null ? Number(r.driver_lng) : undefined,
    driverLocationAt: toIso(r.driver_location_at),
    vehicleRegNo: r.driver_id ? (r.vehicle_reg_no || undefined) : undefined,
    actualDistanceKm: r.actual_distance_km != null ? Number(r.actual_distance_km) : undefined,
    tripAmount: amount,
    commissionRate,
    commissionAmount,
    driverPayable,
    tripStatus: status as any,
    paymentStatus: (r.payment_status || 'PAID') as any,
    notes: r.notes || '',
    createdAt: toIso(r.created_at) || new Date().toISOString(),
    updatedAt: toIso(r.updated_at) || new Date().toISOString(),
    acceptedAt: toIso(r.accepted_at),
    reachedPickupAt: toIso(r.reached_pickup_at),
    arrivedAt: toIso(r.arrived_at),
    boardedAt: toIso(r.boarded_at),
    reachedDropAt: toIso(r.reached_drop_at),
    completedAt: toIso(r.completed_at),
    statusTimeline: statusTimeline || undefined,
  }
}

let threeMonthPurgeStarted = false

async function purgeExpiredThreeMonthDataInNeon(): Promise<void> {
  if (threeMonthPurgeStarted) return
  threeMonthPurgeStarted = true
  try {
    await sql`
      DELETE FROM wallet_transactions
      WHERE wallet_id = ${getActiveWalletId()}
        AND created_at < (CURRENT_DATE - INTERVAL '3 months')
    `
    await sql`
      UPDATE wallet_transactions
      SET related_trip_id = NULL
      WHERE related_trip_id IN (
        SELECT id FROM trips
        WHERE created_at < (CURRENT_DATE - INTERVAL '3 months')
          AND (company_id = ${getActiveCompanyId()} OR company_id = ${getActiveVendorId()})
      )
    `
    await sql`
      DELETE FROM trips
      WHERE created_at < (CURRENT_DATE - INTERVAL '3 months')
        AND (company_id = ${getActiveCompanyId()} OR company_id = ${getActiveVendorId()})
    `
  } catch (err) {
    console.warn('3-month rolling cleanup notice:', err)
  }
}

export async function fetchTripsFromNeon(): Promise<Trip[]> {
  const list = await _fetchTripsFromNeon()
  const driverIds = Array.from(
    new Set(list.map((t) => t.driverId).filter((id): id is string => Boolean(id)))
  )
  if (driverIds.length === 0) return list
  try {
    const controller = new AbortController()
    const tId = setTimeout(() => controller.abort(), 900)
    const rRes = await fetch('/.netlify/functions/redis-live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'getDriverLocs', driverIds }),
      signal: controller.signal,
    })
    clearTimeout(tId)
    if (rRes.ok) {
      const rJson = await rRes.json()
      const locs = rJson?.locations || {}
      return list.map((t) => {
        const loc = t.driverId ? locs[t.driverId] : null
        if (loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng))) {
          return {
            ...t,
            driverLat: Number(loc.lat),
            driverLng: Number(loc.lng),
            driverLocationAt: loc.ts ? String(loc.ts) : t.driverLocationAt,
          }
        }
        return t
      })
    }
  } catch {
    // fallback silently to cached/Neon driver coordinates
  }
  return list
}

async function _fetchTripsFromNeon(): Promise<Trip[]> {
  try {
    void purgeExpiredThreeMonthDataInNeon()
    await ensureTripTimelineColumns()
    const rows = await sql`
      SELECT 
        t.id,
        t.trip_no,
        t.service_type,
        t.passenger_name,
        t.passenger_phone,
        t.pickup,
        t.drop,
        t.pickup_lat,
        t.pickup_lng,
        t.drop_lat,
        t.drop_lng,
        t.scheduled_date,
        t.scheduled_time,
        t.actual_distance_km,
        t.trip_amount,
        t.commission_rate,
        t.commission_amount,
        t.driver_payable,
        t.trip_status,
        t.payment_status,
        t.notes,
        t.created_at,
        t.updated_at,
        t.accepted_at,
        t.reached_pickup_at,
        t.arrived_at,
        t.boarded_at,
        t.reached_drop_at,
        t.completed_at,
        t.status_timeline,
        d.id as driver_id,
        d.name as driver_name,
        d.phone as driver_phone,
        d.current_lat as driver_lat,
        d.current_lng as driver_lng,
        d.last_location_at as driver_location_at,
        v.registration_no as vehicle_reg_no
      FROM trips t
      LEFT JOIN drivers d ON t.driver_id = d.id
      LEFT JOIN vehicles v ON v.id = CASE
        WHEN t.driver_id IS NOT NULL THEN COALESCE(
          (SELECT vehicle_id FROM driver_vehicles WHERE driver_id = d.id LIMIT 1),
          (SELECT id FROM vehicles WHERE driver_id = d.id LIMIT 1)
        )
        ELSE t.vehicle_id
      END
      WHERE (t.company_id = ${getActiveCompanyId()} OR t.company_id = ${getActiveVendorId()})
        AND COALESCE(t.vendor_hidden, false) = false
      ORDER BY t.created_at DESC
      LIMIT 150
    `

    const formatted: Trip[] = rows.map(mapTripRow)

    // Database is the single source of truth:
    // Update local cache to match remote DB exactly. Never resurrect deleted remote trips.
    localStorage.setItem('glide_mock_trips', JSON.stringify(formatted))

    return formatted
  } catch (err) {
    console.warn('Neon DB fetch failed, falling back to local cache:', err)
    const cached = localStorage.getItem('glide_mock_trips')
    return cached ? JSON.parse(cached) : []
  }
}

export async function fetchTripLiveDetailsFromNeon(tripId: string): Promise<Trip | null> {
  try {
    await ensureTripTimelineColumns()
    const rows = await sql`
      SELECT 
        t.id,
        t.trip_no,
        t.service_type,
        t.passenger_name,
        t.passenger_phone,
        t.pickup,
        t.drop,
        t.pickup_lat,
        t.pickup_lng,
        t.drop_lat,
        t.drop_lng,
        t.scheduled_date,
        t.scheduled_time,
        t.actual_distance_km,
        t.trip_amount,
        t.commission_rate,
        t.commission_amount,
        t.driver_payable,
        t.trip_status,
        t.payment_status,
        t.notes,
        t.created_at,
        t.updated_at,
        t.accepted_at,
        t.reached_pickup_at,
        t.arrived_at,
        t.boarded_at,
        t.reached_drop_at,
        t.completed_at,
        t.status_timeline,
        d.id as driver_id,
        d.name as driver_name,
        d.phone as driver_phone,
        d.current_lat as driver_lat,
        d.current_lng as driver_lng,
        d.last_location_at as driver_location_at,
        v.registration_no as vehicle_reg_no
      FROM trips t
      LEFT JOIN drivers d ON t.driver_id = d.id
      LEFT JOIN vehicles v ON v.id = CASE
        WHEN t.driver_id IS NOT NULL THEN COALESCE(
          (SELECT vehicle_id FROM driver_vehicles WHERE driver_id = d.id LIMIT 1),
          (SELECT id FROM vehicles WHERE driver_id = d.id LIMIT 1)
        )
        ELSE t.vehicle_id
      END
      WHERE t.id::text = ${tripId} OR t.trip_no = ${tripId}
      LIMIT 1
    `
    if (rows.length === 0) return null
    const trip = mapTripRow(rows[0])
    if (trip.driverId) {
      try {
        const controller = new AbortController()
        const tId = setTimeout(() => controller.abort(), 1200)
        const rRes = await fetch('/.netlify/functions/redis-live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'getDriverLocs', driverIds: [trip.driverId] }),
          signal: controller.signal,
        })
        clearTimeout(tId)
        if (rRes.ok) {
          const rJson = await rRes.json()
          const loc = rJson?.locations?.[trip.driverId]
          if (loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng))) {
            trip.driverLat = Number(loc.lat)
            trip.driverLng = Number(loc.lng)
            if (loc.ts) trip.driverLocationAt = String(loc.ts)
          }
        }
      } catch {
        // fallback silently to Neon driver coordinates
      }
    }
    return trip
  } catch {
    return null
  }
}

export function createTripInNeon(payload: any): Promise<Trip> {
  return _createTripInNeon(payload)
    .then(async (trip) => {
      await recordPortalAuditLogInNeon({
        action: 'COMPANY_CREATE_TRIP',
        entityType: 'TRIP',
        entityId: trip.tripNo || trip.id,
        reason: `Company created ${trip.serviceType || 'RAC'} booking ${trip.tripNo}`,
        newValue: { tripNo: trip.tripNo, serviceType: trip.serviceType, tripAmount: trip.tripAmount },
      })
      return trip
    })
    .finally(() => {
      const cid = getActiveCompanyId()
      redisDelCache([`vendor:${cid}:trips`, `vendor:${cid}:dashboard`])
    })
}

async function _createTripInNeon(payload: any): Promise<Trip> {
  const tripNo = payload.tripNo || `TRP-${Math.floor(100000 + Math.random() * 900000)}`
  const tripAmount = payload.tripAmount !== undefined ? Number(payload.tripAmount) : 0
  const serviceType = payload.serviceType || (String(payload.tripNo || '').startsWith('ETS-') ? 'ETS' : 'RAC')
  const tripStatus = payload.tripStatus || 'REQUESTED'
  const scheduledDate = payload.scheduledDate || new Date().toISOString().split('T')[0]
  const scheduledTime = payload.scheduledTime || '10:00:00'
  const timeWithSec = scheduledTime.length === 5 ? `${scheduledTime}:00` : scheduledTime

  await ensureTripTimelineColumns()

  try {
    const statusTimelineJson = payload.statusTimeline
      ? JSON.stringify(payload.statusTimeline)
      : null
    const rawNotes = String(payload.notes || '').trim()
    const notesText = rawNotes.includes('[Company Portal]')
      ? rawNotes
      : `[Company Portal] ${rawNotes || 'Created via Glider Company Portal'}`.trim()

    const insertTripRow = async () => {
      const [row] = await sql`
        INSERT INTO trips (
          trip_no,
          source,
          company_id,
          service_type,
          passenger_name,
          passenger_phone,
          pickup,
          drop,
          pickup_lat,
          pickup_lng,
          drop_lat,
          drop_lng,
          pickup_place_id,
          drop_place_id,
          scheduled_date,
          scheduled_time,
          trip_amount,
          trip_status,
          payment_status,
          payment_method,
          financial_source,
          vendor_hidden,
          notes,
          status_timeline
        ) VALUES (
          ${tripNo},
          'COMPANY',
          ${getActiveCompanyId()},
          ${serviceType},
          ${payload.passengerName || 'Passenger'},
          ${payload.passengerPhone || '0000000000'},
          ${payload.pickup || 'Pickup Location'},
          ${payload.drop || 'Drop Location'},
          ${payload.pickupLat ?? null},
          ${payload.pickupLng ?? null},
          ${payload.dropLat ?? null},
          ${payload.dropLng ?? null},
          ${payload.pickupPlaceId ?? null},
          ${payload.dropPlaceId ?? null},
          ${scheduledDate},
          ${timeWithSec},
          ${tripAmount},
          'REQUESTED',
          'PENDING',
          'ADMIN_BILLING',
          'COMPANY_PORTAL',
          false,
          ${notesText},
          ${statusTimelineJson}::jsonb
        )
        RETURNING *
      `
      return row
    }

    let inserted: any
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        inserted = await insertTripRow()
        break
      } catch (insertErr: any) {
        const msg = String(insertErr?.message || '')
        if (attempt === 3) throw insertErr
        if (/trip_source/i.test(msg)) {
          await sql`ALTER TYPE trip_source ADD VALUE IF NOT EXISTS 'COMPANY'`
        } else if (/payment_method/i.test(msg)) {
          await sql`ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'ADMIN_BILLING'`
        } else if (/financial_source/i.test(msg)) {
          await sql`ALTER TYPE financial_source ADD VALUE IF NOT EXISTS 'COMPANY_PORTAL'`
        } else if (/trip_status/i.test(msg)) {
          await sql`ALTER TYPE trip_status ADD VALUE IF NOT EXISTS 'REQUESTED'`
        } else {
          throw insertErr
        }
      }
    }

    const savedAmount = inserted.trip_amount != null ? Number(inserted.trip_amount) : tripAmount
    const newTrip: Trip = {
      id: String(inserted.id),
      tripNo: inserted.trip_no,
      serviceType: (inserted.service_type || serviceType) as ServiceType,
      passengerName: inserted.passenger_name,
      passengerPhone: inserted.passenger_phone,
      pickup: inserted.pickup,
      drop: inserted.drop,
      scheduledDate,
      scheduledTime: scheduledTime.slice(0, 5),
      tripAmount: savedAmount,
      commissionRate: 0.15,
      commissionAmount: Math.round(savedAmount * 0.15),
      driverPayable: savedAmount - Math.round(savedAmount * 0.15),
      tripStatus: (inserted.trip_status || tripStatus) as TripStatus,
      paymentStatus: 'PENDING',
      notes: inserted.notes,
      createdAt: inserted.created_at ? new Date(inserted.created_at).toISOString() : new Date().toISOString(),
      updatedAt: inserted.updated_at ? new Date(inserted.updated_at).toISOString() : new Date().toISOString(),
    }

    const existing = JSON.parse(localStorage.getItem('glide_mock_trips') || '[]')
    localStorage.setItem('glide_mock_trips', JSON.stringify([newTrip, ...existing]))

    return newTrip
  } catch (err) {
    console.error('Failed to create trip in Neon DB:', err)
    throw err
  }
}

export function updateTripInNeon(id: string, payload: any): Promise<Trip | null> {
  return _updateTripInNeon(id, payload)
    .then(async (trip) => {
      if (trip) {
        await recordPortalAuditLogInNeon({
          action: 'COMPANY_UPDATE_TRIP',
          entityType: 'TRIP',
          entityId: trip.tripNo || id,
          reason: `Company updated booking ${trip.tripNo || id}`,
          newValue: { tripStatus: trip.tripStatus, scheduledDate: trip.scheduledDate, scheduledTime: trip.scheduledTime, tripAmount: trip.tripAmount },
        })
      }
      return trip
    })
    .finally(() => {
      const cid = getActiveCompanyId()
      redisDelCache([`vendor:${cid}:trips`, `vendor:${cid}:dashboard`])
    })
}

async function _updateTripInNeon(id: string, payload: any): Promise<Trip | null> {
  try {
    const status = payload.tripStatus || payload.status || null
    const notes = payload.notes !== undefined ? payload.notes : null
    const tripAmount = payload.tripAmount !== undefined ? Number(payload.tripAmount) : null

    // Check if fare increased (e.g. Fare Boost) so wallet debit is synced
    let fareDiff = 0
    let tripNo = id
    if (tripAmount !== null) {
      try {
        const prevRows = await sql`
          SELECT trip_no, trip_amount FROM trips WHERE (id::text = ${id} OR trip_no = ${id}) LIMIT 1
        `
        if (prevRows.length > 0) {
          tripNo = prevRows[0].trip_no
          const oldFare = Number(prevRows[0].trip_amount) || 0
          if (tripAmount > oldFare) {
            fareDiff = tripAmount - oldFare
          }
        }
      } catch (e) {
        console.warn('Fare check warning:', e)
      }
    }

    const rows = await sql`
      UPDATE trips
      SET trip_status = COALESCE(${status}::trip_status, trip_status),
          notes = COALESCE(${notes}, notes),
          trip_amount = COALESCE(${tripAmount}, trip_amount),
          updated_at = NOW()
      WHERE (id::text = ${id} OR trip_no = ${id})
      RETURNING *
    `
    if (rows.length > 0) {
      const r = rows[0]
      const amount = Number(r.trip_amount) || 1200
      const commissionRate = 0.15
      const commissionAmount = Math.round(amount * commissionRate)
      const driverPayable = amount - commissionAmount

      // If fare was boosted, auto-debit the fare increase from wallet so balance remains synced
      if (fareDiff > 0) {
        try {
          const currentWallet = await fetchWalletFromNeon()
          const prevBalance = currentWallet.balance
          const newBalance = Math.max(0, prevBalance - fareDiff)
          await sql`
            UPDATE wallets
            SET balance = ${newBalance}, updated_at = NOW()
            WHERE id = ${getActiveWalletId()} OR entity_id = ${getActiveVendorId()}
          `
          const [txRow] = await sql`
            INSERT INTO wallet_transactions (
              wallet_id, type, amount, previous_balance, new_balance, reference, description, related_trip_id, created_at
            ) VALUES (
              ${getActiveWalletId()}, 'DEBIT', ${fareDiff}, ${prevBalance}, ${newBalance}, ${'BOOST-' + tripNo}, ${'Trip fare boost: ' + tripNo + ' (+â‚¹' + fareDiff + ')'}, ${r.id}, NOW()
            )
            RETURNING *
          `
          localStorage.setItem('glide_mock_wallet_balance', String(newBalance))
          const existingTxs: WalletTransaction[] = JSON.parse(localStorage.getItem('glide_mock_txs') || '[]')
          const boostTx: WalletTransaction = {
            id: String(txRow?.id || `tx_${Date.now()}`),
            type: 'DEBIT',
            amount: fareDiff,
            previousBalance: prevBalance,
            newBalance,
            reference: 'BOOST-' + tripNo,
            description: 'Trip fare boost: ' + tripNo + ' (+â‚¹' + fareDiff + ')',
            relatedTripId: String(r.id),
            createdAt: new Date().toISOString(),
          }
          localStorage.setItem('glide_mock_txs', JSON.stringify([boostTx, ...existingTxs]))
        } catch (bErr) {
          console.warn('Fare boost wallet debit warning:', bErr)
        }
      }

      const updatedTrip: Trip = {
        id: String(r.id),
        tripNo: r.trip_no,
        serviceType: r.service_type,
        passengerName: r.passenger_name,
        passengerPhone: r.passenger_phone,
        pickup: r.pickup,
        drop: r.drop,
        scheduledDate:
          r.scheduled_date instanceof Date
            ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(r.scheduled_date)
            : /^\d{4}-\d{2}-\d{2}$/.test(String(r.scheduled_date || '').trim())
              ? String(r.scheduled_date).trim()
              : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
                  new Date(r.scheduled_date)
                ),
        scheduledTime: String(r.scheduled_time || '10:00').slice(0, 5),
        tripAmount: amount,
        commissionRate,
        commissionAmount,
        driverPayable,
        tripStatus: r.trip_status,
        paymentStatus: r.payment_status || 'PAID',
        notes: r.notes,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }

      const existing: Trip[] = JSON.parse(localStorage.getItem('glide_mock_trips') || '[]')
      const updatedList = existing.map((t) => (t.id === id || t.tripNo === id ? updatedTrip : t))
      localStorage.setItem('glide_mock_trips', JSON.stringify(updatedList))
      return updatedTrip
    }
    return null
  } catch (err) {
    console.error('Update trip in Neon DB failed:', err)
    const existing: Trip[] = JSON.parse(localStorage.getItem('glide_mock_trips') || '[]')
    const updated = existing.map((t) => {
      if (t.id === id || t.tripNo === id) {
        return {
          ...t,
          ...(payload.tripStatus ? { tripStatus: payload.tripStatus } : {}),
          ...(payload.notes ? { notes: payload.notes } : {}),
          ...(payload.tripAmount !== undefined ? { tripAmount: Number(payload.tripAmount) } : {}),
          updatedAt: new Date().toISOString(),
        }
      }
      return t
    })
    localStorage.setItem('glide_mock_trips', JSON.stringify(updated))
    return updated.find((t) => t.id === id || t.tripNo === id) || null
  }
}

export function deleteTripFromNeon(idOrTripNo: string): Promise<boolean> {
  return _deleteTripFromNeon(idOrTripNo)
    .then(async (ok) => {
      if (ok) {
        await recordPortalAuditLogInNeon({
          action: 'COMPANY_DELETE_TRIP',
          entityType: 'TRIP',
          entityId: idOrTripNo,
          reason: `Company deleted/cancelled booking ${idOrTripNo}`,
        })
      }
      return ok
    })
    .finally(() => {
      const cid = getActiveCompanyId()
      redisDelCache([`vendor:${cid}:trips`, `vendor:${cid}:dashboard`])
    })
}

async function _deleteTripFromNeon(idOrTripNo: string): Promise<boolean> {
  try {
    // 1. Look up trip before deletion to verify deletability and refund eligibility
    let tripToRefund: { id: string; trip_no: string; trip_amount: number; trip_status: string; driver_id: string | null } | null = null
    try {
      const tripRows = await sql`
        SELECT id, trip_no, trip_amount, trip_status, driver_id
        FROM trips 
        WHERE (id::text = ${idOrTripNo} OR trip_no = ${idOrTripNo}) 
        LIMIT 1
      `
      if (tripRows.length > 0) {
        tripToRefund = {
          id: String(tripRows[0].id),
          trip_no: String(tripRows[0].trip_no),
          trip_amount: Number(tripRows[0].trip_amount) || 0,
          trip_status: String(tripRows[0].trip_status || ''),
          driver_id: tripRows[0].driver_id ? String(tripRows[0].driver_id) : null,
        }
      }
    } catch (lookupErr) {
      console.warn('Trip lookup before delete notice:', lookupErr)
    }

    // Fallback: check local trips if not found in DB
    if (!tripToRefund) {
      const localTrips: Trip[] = JSON.parse(localStorage.getItem('glide_mock_trips') || '[]');
      const matched = localTrips.find((t) => t.id === idOrTripNo || t.tripNo === idOrTripNo)
      if (matched) {
        tripToRefund = {
          id: matched.id,
          trip_no: matched.tripNo,
          trip_amount: Number(matched.tripAmount) || 0,
          trip_status: matched.tripStatus,
          driver_id: matched.driverId || null,
        }
      }
    }

    if (tripToRefund) {
      const upperStatus = tripToRefund.trip_status.toUpperCase()
      const isUnassignedPending =
        !tripToRefund.driver_id &&
        ['PENDING', 'CONFIRMED', 'TRIP_CREATED', 'SEARCHING_DRIVER'].includes(upperStatus)

      if (!isUnassignedPending) {
        throw new Error('Completed, cancelled, or driver-accepted trips cannot be deleted.')
      }
    }

    // 2. If unassigned trip is deleted before completion/cancellation, automatically refund 100% of the fare back to wallet
    if (
      tripToRefund &&
      tripToRefund.trip_amount > 0 &&
      !['COMPLETED', 'TRIP_COMPLETED', 'CANCELLED'].includes(tripToRefund.trip_status.toUpperCase())
    ) {
      try {
        const currentWallet = await fetchWalletFromNeon()
        const prevBalance = currentWallet.balance
        const refundAmount = tripToRefund.trip_amount
        const newBalance = prevBalance + refundAmount

        await sql`
          UPDATE wallets
          SET balance = ${newBalance}, updated_at = NOW()
          WHERE id = ${getActiveWalletId()} OR entity_id = ${getActiveVendorId()}
        `

        const [txRow] = await sql`
          INSERT INTO wallet_transactions (
            wallet_id,
            type,
            amount,
            previous_balance,
            new_balance,
            reference,
            description,
            related_trip_id,
            created_at
          ) VALUES (
            ${getActiveWalletId()},
            'CREDIT',
            ${refundAmount},
            ${prevBalance},
            ${newBalance},
            ${'REFUND-' + tripToRefund.trip_no},
            ${'Refund for cancelled trip: ' + tripToRefund.trip_no},
            ${tripToRefund.id},
            NOW()
          )
          RETURNING *
        `

        localStorage.setItem('glide_mock_wallet_balance', String(newBalance))
        const existingTxs: WalletTransaction[] = JSON.parse(localStorage.getItem('glide_mock_txs') || '[]')
        const refundTx: WalletTransaction = {
          id: String(txRow?.id || `tx_${Date.now()}`),
          type: 'CREDIT',
          amount: refundAmount,
          previousBalance: prevBalance,
          newBalance,
          reference: 'REFUND-' + tripToRefund.trip_no,
          description: 'Refund for cancelled trip: ' + tripToRefund.trip_no,
          relatedTripId: String(tripToRefund.id),
          createdAt: new Date().toISOString(),
        }
        localStorage.setItem('glide_mock_txs', JSON.stringify([refundTx, ...existingTxs]))
      } catch (refundErr) {
        console.warn('Trip cancellation refund warning:', refundErr)
      }
    }

    // 3. Hard-delete unassigned pending/searching trips that no driver has accepted.
    const delKey = tripToRefund?.id || idOrTripNo
    await sql`DELETE FROM trip_stops WHERE trip_id::text = ${delKey}`.catch(() => {})
    await sql`DELETE FROM trip_status_logs WHERE trip_id::text = ${delKey}`.catch(() => {})
    await sql`DELETE FROM trip_status_history WHERE trip_id::text = ${delKey}`.catch(() => {})
    await sql`DELETE FROM ride_stops WHERE ride_id::text = ${delKey}`.catch(() => {})
    await sql`DELETE FROM payments WHERE trip_id::text = ${delKey}`.catch(() => {})
    await sql`DELETE FROM commissions WHERE trip_id::text = ${delKey}`.catch(() => {})
    await sql`DELETE FROM refunds WHERE trip_id::text = ${delKey}`.catch(() => {})
    await sql`
      DELETE FROM trips 
      WHERE (id::text = ${idOrTripNo} OR trip_no = ${idOrTripNo})
    `
    try {
      const localTrips: Trip[] = JSON.parse(localStorage.getItem('glide_mock_trips') || '[]')
      const filtered = localTrips.filter((t) => t.id !== idOrTripNo && t.tripNo !== idOrTripNo)
      localStorage.setItem('glide_mock_trips', JSON.stringify(filtered))
    } catch {}

    return true
  } catch (err) {
    console.error('Delete from Neon DB failed:', err)
    throw err
  }
}

// =========================================================================
// 2. WALLET & TRANSACTIONS MANAGEMENT (NEON DB)
// =========================================================================

export async function fetchWalletFromNeon(): Promise<Wallet> {
  try {
    const rows = await sql`
      SELECT id, balance, entity_type, entity_id
      FROM wallets
      WHERE id = ${getActiveWalletId()} OR entity_id = ${getActiveVendorId()}
      LIMIT 1
    `
    if (rows.length > 0) {
      const w = rows[0]
      const balance = parseFloat(w.balance || 0)
      localStorage.setItem('glide_mock_wallet_balance', String(balance))
      return {
        id: String(w.id),
        balance,
        entityType: w.entity_type,
        entityId: String(w.entity_id),
      }
    }
  } catch (err) {
    console.warn('Neon DB fetchWallet failed, falling back to local cache:', err)
  }
  const balance = parseFloat(localStorage.getItem('glide_mock_wallet_balance') || '2500')
  return {
    id: getActiveWalletId(),
    balance,
    entityType: 'VENDOR',
    entityId: getActiveVendorId(),
  }
}

export async function fetchTransactionsFromNeon(
  params?: Record<string, string>
): Promise<WalletTransaction[]> {
  try {
    const typeFilter = params?.type
    let rows: any[] = []
    if (typeFilter && (typeFilter === 'CREDIT' || typeFilter === 'DEBIT')) {
      rows = await sql`
        SELECT id, wallet_id, type, amount, previous_balance, new_balance, reference, description, related_trip_id, created_at
        FROM wallet_transactions
        WHERE wallet_id = ${getActiveWalletId()} AND type = ${typeFilter}
        ORDER BY created_at DESC
        LIMIT 200
      `
    } else {
      rows = await sql`
        SELECT id, wallet_id, type, amount, previous_balance, new_balance, reference, description, related_trip_id, created_at
        FROM wallet_transactions
        WHERE wallet_id = ${getActiveWalletId()}
        ORDER BY created_at DESC
        LIMIT 200
      `
    }
    const formatted: WalletTransaction[] = rows.map((r: any) => ({
      id: String(r.id),
      type: r.type,
      amount: parseFloat(r.amount || 0),
      previousBalance: parseFloat(r.previous_balance || 0),
      newBalance: parseFloat(r.new_balance || 0),
      reference: r.reference || '',
      description: r.description || '',
      relatedTripId: r.related_trip_id ? String(r.related_trip_id) : undefined,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    }))
    // Seamless sync: merge any locally stored transactions so nothing is dropped
    const localTxs: WalletTransaction[] = JSON.parse(localStorage.getItem('glide_mock_txs') || '[]')
    const remoteRefs = new Set(formatted.map((t) => t.reference || t.id))
    const unsyncedTxs = localTxs.filter((lt) => !remoteRefs.has(lt.reference || lt.id))
    const mergedTxs = [...formatted, ...unsyncedTxs]
    localStorage.setItem('glide_mock_txs', JSON.stringify(mergedTxs))
    return mergedTxs
  } catch (err) {
    console.warn('Neon DB fetchTransactions failed, falling back to local cache:', err)
    const cached = localStorage.getItem('glide_mock_txs')
    return cached ? JSON.parse(cached) : []
  }
}

export async function rechargeWalletInNeon(
  amount: number,
  reference: string = `PAY-RZP-${Date.now()}`,
  description: string = 'Razorpay Instant Wallet Top-Up'
): Promise<{ newBalance: number; transaction: WalletTransaction }> {
  try {
    const currentWallet = await fetchWalletFromNeon()
    const prevBalance = currentWallet.balance
    const newBalance = prevBalance + amount

    await sql`
      UPDATE wallets
      SET balance = ${newBalance}, updated_at = NOW()
      WHERE id = ${getActiveWalletId()}
    `

    const [tx] = await sql`
      INSERT INTO wallet_transactions (
        wallet_id,
        type,
        amount,
        previous_balance,
        new_balance,
        reference,
        description,
        created_at
      ) VALUES (
        ${getActiveWalletId()},
        'CREDIT',
        ${amount},
        ${prevBalance},
        ${newBalance},
        ${reference},
        ${description},
        NOW()
      )
      RETURNING *
    `

    const newTx: WalletTransaction = {
      id: String(tx.id),
      type: 'CREDIT',
      amount,
      previousBalance: prevBalance,
      newBalance,
      reference,
      description,
      createdAt: new Date().toISOString(),
    }

    localStorage.setItem('glide_mock_wallet_balance', String(newBalance))
    const existingTxs: WalletTransaction[] = JSON.parse(localStorage.getItem('glide_mock_txs') || '[]')
    localStorage.setItem('glide_mock_txs', JSON.stringify([newTx, ...existingTxs]))

    return { newBalance, transaction: newTx }
  } catch (err) {
    console.error('Neon DB recharge failed, saving locally:', err)
    const prevBalance = parseFloat(localStorage.getItem('glide_mock_wallet_balance') || '2500')
    const newBalance = prevBalance + amount
    localStorage.setItem('glide_mock_wallet_balance', String(newBalance))
    const fallbackTx: WalletTransaction = {
      id: `tx_${Date.now()}`,
      type: 'CREDIT',
      amount,
      previousBalance: prevBalance,
      newBalance,
      reference,
      description,
      createdAt: new Date().toISOString(),
    }
    const existingTxs: WalletTransaction[] = JSON.parse(localStorage.getItem('glide_mock_txs') || '[]')
    localStorage.setItem('glide_mock_txs', JSON.stringify([fallbackTx, ...existingTxs]))
    return { newBalance, transaction: fallbackTx }
  }
}

export async function withdrawWalletInNeon(
  amount: number,
  method: string = 'BANK_TRANSFER',
  details?: any
): Promise<{ balance: number; transaction: WalletTransaction }> {
  try {
    const currentWallet = await fetchWalletFromNeon()
    const prevBalance = currentWallet.balance
    const newBalance = Math.max(0, prevBalance - amount)
    const reference = `WDR-${Date.now()}`
    const description = `Payout Withdrawal (${method})`

    await sql`
      UPDATE wallets
      SET balance = ${newBalance}, updated_at = NOW()
      WHERE id = ${getActiveWalletId()}
    `

    const [tx] = await sql`
      INSERT INTO wallet_transactions (
        wallet_id,
        type,
        amount,
        previous_balance,
        new_balance,
        reference,
        description,
        created_at
      ) VALUES (
        ${getActiveWalletId()},
        'DEBIT',
        ${amount},
        ${prevBalance},
        ${newBalance},
        ${reference},
        ${description},
        NOW()
      )
      RETURNING *
    `

    const newTx: WalletTransaction = {
      id: String(tx.id),
      type: 'DEBIT',
      amount,
      previousBalance: prevBalance,
      newBalance,
      reference,
      description,
      createdAt: new Date().toISOString(),
    }

    localStorage.setItem('glide_mock_wallet_balance', String(newBalance))
    const existingTxs: WalletTransaction[] = JSON.parse(localStorage.getItem('glide_mock_txs') || '[]')
    localStorage.setItem('glide_mock_txs', JSON.stringify([newTx, ...existingTxs]))

    return { balance: newBalance, transaction: newTx }
  } catch (err) {
    console.error('Neon DB withdraw failed:', err)
    const prevBalance = parseFloat(localStorage.getItem('glide_mock_wallet_balance') || '0')
    const newBalance = Math.max(0, prevBalance - amount)
    localStorage.setItem('glide_mock_wallet_balance', String(newBalance))
    const fallbackTx: WalletTransaction = {
      id: `tx_${Date.now()}`,
      type: 'DEBIT',
      amount,
      previousBalance: prevBalance,
      newBalance,
      reference: `WDR-${Date.now()}`,
      description: `Payout Withdrawal (${method})`,
      createdAt: new Date().toISOString(),
    }
    return { balance: newBalance, transaction: fallbackTx }
  }
}

export async function deleteTransactionFromNeon(id: string): Promise<boolean> {
  try {
    await sql`
      DELETE FROM wallet_transactions
      WHERE id::text = ${id} AND wallet_id = ${getActiveWalletId()}
    `
    const existing: WalletTransaction[] = JSON.parse(localStorage.getItem('glide_mock_txs') || '[]')
    localStorage.setItem('glide_mock_txs', JSON.stringify(existing.filter((t) => t.id !== id)))
    return true
  } catch (err) {
    console.error('Delete transaction from Neon DB failed:', err)
    return false
  }
}

export async function updateTransactionInNeon(
  id: string,
  payload: Partial<WalletTransaction>
): Promise<WalletTransaction | null> {
  try {
    const desc = payload.description
    const ref = payload.reference
    const rows = await sql`
      UPDATE wallet_transactions
      SET description = COALESCE(${desc}, description),
          reference = COALESCE(${ref}, reference)
      WHERE id::text = ${id} AND wallet_id = ${getActiveWalletId()}
      RETURNING *
    `
    if (rows.length > 0) {
      const updated = rows[0]
      return {
        id: String(updated.id),
        type: updated.type,
        amount: parseFloat(updated.amount),
        previousBalance: parseFloat(updated.previous_balance),
        newBalance: parseFloat(updated.new_balance),
        reference: updated.reference,
        description: updated.description,
        createdAt: new Date(updated.created_at).toISOString(),
      }
    }
  } catch (err) {
    console.error('Update transaction in Neon DB failed:', err)
  }
  return null
}

// =========================================================================
// 3. DRIVERS & VEHICLES (NEON DB)
// =========================================================================

export function fetchDriversFromNeon(): Promise<Driver[]> {
  return withRedisCache(`vendor:${getActiveCompanyId()}:drivers`, 45, _fetchDriversFromNeon)
}

async function _fetchDriversFromNeon(): Promise<Driver[]> {
  try {
    const rows = await sql`
      SELECT d.id, d.name, d.phone, d.license_no, d.is_active, d.total_trips, d.company_id, d.created_at,
             v.registration_no as vehicle_reg_no, v.model as vehicle_model
      FROM drivers d
      LEFT JOIN driver_vehicles dv ON d.id = dv.driver_id
      LEFT JOIN vehicles v ON dv.vehicle_id = v.id
      WHERE d.company_id = ${getActiveCompanyId()}
      ORDER BY d.created_at DESC
    `
    if (rows.length > 0) {
      const list: Driver[] = rows.map((r: any) => ({
        id: String(r.id),
        name: r.name || 'Assigned Driver',
        phone: r.phone || '',
        licenseNo: r.license_no || '',
        isActive: Boolean(r.is_active),
        vehicleRegNo: r.driver_id ? (r.vehicle_reg_no || undefined) : undefined,
        vehicleModel: r.vehicle_model || undefined,
        activeTrips: Number(r.total_trips || 0),
        companyId: String(r.company_id),
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      }))
      localStorage.setItem('glide_mock_drivers', JSON.stringify(list))
      return list
    }
  } catch (err) {
    console.warn('Neon DB fetchDrivers failed:', err)
  }
  const cached = localStorage.getItem('glide_mock_drivers')
  return cached ? JSON.parse(cached) : []
}

export function fetchVehiclesFromNeon(): Promise<Vehicle[]> {
  return withRedisCache(`vendor:${getActiveCompanyId()}:vehicles`, 45, _fetchVehiclesFromNeon)
}

async function _fetchVehiclesFromNeon(): Promise<Vehicle[]> {
  try {
    const rows = await sql`
      SELECT v.*, d.name as driver_name, d.id as driver_id
      FROM vehicles v
      LEFT JOIN driver_vehicles dv ON v.id = dv.vehicle_id
      LEFT JOIN drivers d ON dv.driver_id = d.id
      WHERE v.company_id = ${getActiveCompanyId()}
      ORDER BY v.created_at DESC
    `
    if (rows.length > 0) {
      const list: Vehicle[] = rows.map((r: any) => ({
        id: String(r.id),
        registrationNo: r.registration_no || 'KA-01-MJ-5821',
        type: r.type || 'Sedan',
        model: r.model || 'Swift Dzire',
        capacity: Number(r.capacity || 4),
        isActive: Boolean(r.is_active),
        driverId: r.driver_id ? String(r.driver_id) : undefined,
        driverName: r.driver_name || undefined,
        companyId: String(r.company_id),
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      }))
      localStorage.setItem('glide_mock_vehicles', JSON.stringify(list))
      return list
    }
  } catch (err) {
    console.warn('Neon DB fetchVehicles failed:', err)
  }
  const cached = localStorage.getItem('glide_mock_vehicles')
  return cached ? JSON.parse(cached) : []
}

// =========================================================================
// 4. DASHBOARD AGGREGATE (NEON DB)
// =========================================================================

export function fetchDashboardFromNeon(): Promise<DashboardData> {
  return _fetchDashboardFromNeon()
}

async function _fetchDashboardFromNeon(): Promise<DashboardData> {
  const companyId = getActiveCompanyId()
  const vendorId = getActiveVendorId()
  const walletId = getActiveWalletId()

  const [trips, summaryRows] = await Promise.all([
    fetchTripsFromNeon(),
    sql`
      WITH w AS (
        SELECT balance
        FROM wallets
        WHERE id = ${walletId} OR entity_id = ${vendorId}
        LIMIT 1
      ),
      d AS (
        SELECT
          count(*)::int AS total_drivers,
          count(*) FILTER (WHERE is_active = true)::int AS active_drivers
        FROM drivers
        WHERE company_id = ${companyId}
      ),
      tx AS (
        SELECT id, wallet_id, type, amount, previous_balance, new_balance, reference, description, related_trip_id, created_at
        FROM wallet_transactions
        WHERE wallet_id = ${walletId}
        ORDER BY created_at DESC
        LIMIT 5
      )
      SELECT
        COALESCE((SELECT balance FROM w), 0)::float AS wallet_balance,
        COALESCE((SELECT total_drivers FROM d), 0)::int AS total_drivers,
        COALESCE((SELECT active_drivers FROM d), 0)::int AS active_drivers,
        COALESCE((SELECT json_agg(tx) FROM tx), '[]'::json) AS recent_txs
    `.catch(() => []),
  ])

  const summary: any = summaryRows[0] || {}
  const rawTxs: any[] = Array.isArray(summary.recent_txs) ? summary.recent_txs : []
  const recentTransactions: WalletTransaction[] = rawTxs.map((r: any) => ({
    id: String(r.id),
    walletId: String(r.wallet_id),
    type: String(r.type || 'CREDIT').toUpperCase() as 'CREDIT' | 'DEBIT',
    amount: parseFloat(r.amount || 0),
    previousBalance: parseFloat(r.previous_balance || 0),
    newBalance: parseFloat(r.new_balance || 0),
    reference: r.reference || undefined,
    description: r.description || '',
    relatedTripId: r.related_trip_id || undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }))

  const walletBalance =
    typeof summary.wallet_balance === 'number'
      ? summary.wallet_balance
      : parseFloat(localStorage.getItem('glide_mock_wallet_balance') || '0')

  return {
    todayTrips: {
      total: trips.length,
      pending: trips.filter((t) => t.tripStatus === 'PENDING' || t.tripStatus === 'TRIP_CREATED').length,
      confirmed: trips.filter((t) => t.tripStatus === 'CONFIRMED').length,
      inProgress: trips.filter((t) =>
        ['IN_PROGRESS', 'SEARCHING_DRIVER', 'DRIVER_ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'TRIP_STARTED'].includes(t.tripStatus)
      ).length,
      completed: trips.filter((t) => t.tripStatus === 'COMPLETED').length,
      cancelled: trips.filter((t) => t.tripStatus === 'CANCELLED').length,
    },
    walletBalance,
    lowBalanceThreshold: 1000,
    activeDrivers: Number(summary.active_drivers ?? 0),
    totalDrivers: Number(summary.total_drivers ?? 0),
    upcomingTrips: trips.filter((t) => ['PENDING', 'CONFIRMED', 'TRIP_CREATED'].includes(t.tripStatus)),
    recentTrips: trips.slice(0, 10),
    recentTransactions,
  }
}

// =========================================================================
// 5. CORPORATE EMPLOYEES ROSTER (NEON DB)
// =========================================================================

export interface CorporateEmployee {
  id: string
  name: string
  phone: string
  company: string
  address: string
  lat: number
  lng: number
  department?: string
  gender?: 'MALE' | 'FEMALE'
  loginTime?: string
  logoutTime?: string
}

export async function fetchCorporateEmployeesFromNeon(): Promise<CorporateEmployee[]> {
  try {
    let savedCompany = getSavedCompanyLocation()
    if (!savedCompany?.companyName) {
      savedCompany = await fetchVendorCompanyLocationFromNeon().catch(() => null)
    }
    const resolvedCompany = savedCompany?.companyName?.trim() || 'Company Office'
    const rows = await sql`
      SELECT id, name, phone, address, lat, lng, department, gender, login_time, logout_time, company_id
      FROM corporate_employees
      WHERE company_id = ${getActiveCompanyId()}
      ORDER BY created_at DESC
    `
    const list: CorporateEmployee[] = rows.map((r: any) => ({
      id: String(r.id),
      name: String(r.name || ''),
      phone: String(r.phone || ''),
      company: resolvedCompany,
      address: String(r.address || ''),
      lat: Number(r.lat) || 12.9298,
      lng: Number(r.lng) || 77.6743,
      department: r.department || 'General',
      gender: (r.gender || 'FEMALE') as 'MALE' | 'FEMALE',
      loginTime: r.login_time ? String(r.login_time) : undefined,
      logoutTime: r.logout_time ? String(r.logout_time) : undefined,
    }))
    // Store in localStorage as sync cache
    localStorage.setItem('ETS_SAVED_EMPLOYEES', JSON.stringify(list))
    return list
  } catch (err) {
    console.warn('Neon DB fetchCorporateEmployees failed:', err)
    const cached = localStorage.getItem('ETS_SAVED_EMPLOYEES')
    return cached ? JSON.parse(cached) : []
  }
}

export async function insertCorporateEmployeeInNeon(emp: CorporateEmployee): Promise<CorporateEmployee> {
  try {
    await sql`
      INSERT INTO corporate_employees (
        id, company_id, vendor_id, name, phone, address, lat, lng, department, gender, login_time, logout_time, created_at, updated_at
      ) VALUES (
        ${emp.id},
        ${getActiveCompanyId()},
        ${getActiveVendorId()},
        ${emp.name},
        ${emp.phone},
        ${emp.address},
        ${emp.lat || 12.9298},
        ${emp.lng || 77.6743},
        ${emp.department || 'General'},
        ${emp.gender || 'FEMALE'},
        ${emp.loginTime || null},
        ${emp.logoutTime || null},
        NOW(),
        NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        phone = EXCLUDED.phone,
        address = EXCLUDED.address,
        lat = EXCLUDED.lat,
        lng = EXCLUDED.lng,
        department = EXCLUDED.department,
        gender = EXCLUDED.gender,
        login_time = EXCLUDED.login_time,
        logout_time = EXCLUDED.logout_time,
        updated_at = NOW()
    `
  } catch (err) {
    console.warn('Neon DB insertCorporateEmployee failed:', err)
  }
  return emp
}

export async function bulkInsertCorporateEmployeesInNeon(employees: CorporateEmployee[]): Promise<void> {
  for (const emp of employees) {
    await insertCorporateEmployeeInNeon(emp)
  }
}

export async function deleteCorporateEmployeeInNeon(id: string): Promise<boolean> {
  try {
    await sql`
      DELETE FROM corporate_employees
      WHERE id = ${id} AND company_id = ${getActiveCompanyId()}
    `
    const cached = localStorage.getItem('ETS_SAVED_EMPLOYEES')
    if (cached) {
      const list: CorporateEmployee[] = JSON.parse(cached)
      const updated = list.filter((e) => e.id !== id)
      localStorage.setItem('ETS_SAVED_EMPLOYEES', JSON.stringify(updated))
    }
    return true
  } catch (err) {
    console.warn('Neon DB deleteCorporateEmployee failed:', err)
    return false
  }
}

export async function bulkDeleteCorporateEmployeesInNeon(ids: string[]): Promise<boolean> {
  try {
    await sql`
      DELETE FROM corporate_employees
      WHERE id = ANY(${ids}) AND company_id = ${getActiveCompanyId()}
    `
    const cached = localStorage.getItem('ETS_SAVED_EMPLOYEES')
    if (cached) {
      const list: CorporateEmployee[] = JSON.parse(cached)
      const idSet = new Set(ids)
      const updated = list.filter((e) => !idSet.has(e.id))
      localStorage.setItem('ETS_SAVED_EMPLOYEES', JSON.stringify(updated))
    }
    return true
  } catch (err) {
    console.warn('Neon DB bulkDeleteCorporateEmployees failed:', err)
    return false
  }
}

// =========================================================================
// VENDOR COMPANY SETTINGS (NEON DB â€” CROSS-DEVICE PERSISTENCE)
// =========================================================================

export function getCurrentVendorAccountKey(): string {
  try {
    const rawUser = sessionStorage.getItem('user')
    if (rawUser && rawUser !== 'undefined') {
      const parsed = JSON.parse(rawUser)
      if (parsed?.email) return String(parsed.email).toLowerCase().trim()
      if (parsed?.id) return String(parsed.id).trim()
    }
  } catch {}
  return getActiveVendorId()
}

let vendorCompanySettingsEnsured = false

async function ensureVendorCompanySettingsTable(): Promise<void> {
  if (vendorCompanySettingsEnsured) return
  await sql`
    CREATE TABLE IF NOT EXISTS vendor_company_settings (
      account_key TEXT PRIMARY KEY,
      company_name TEXT NOT NULL,
      address TEXT NOT NULL,
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      updated_at BIGINT,
      saved_at TIMESTAMPTZ DEFAULT NOW()
    )
  `
  vendorCompanySettingsEnsured = true
}

export async function fetchVendorCompanyLocationFromNeon(
  accountKey?: string
): Promise<SavedCompanyLocation | null> {
  const key = accountKey || getCurrentVendorAccountKey()
  try {
    await ensureVendorCompanySettingsTable()
    const rows = await sql`
      SELECT company_name, address, lat, lng, updated_at
      FROM vendor_company_settings
      WHERE account_key = ${key}
      LIMIT 1
    `
    if (!rows || rows.length === 0) return null
    const row = rows[0] as any
    const location: SavedCompanyLocation = {
      companyName: String(row.company_name || '').trim(),
      address: String(row.address || '').trim(),
      lat: typeof row.lat === 'number' ? row.lat : row.lat != null ? Number(row.lat) : null,
      lng: typeof row.lng === 'number' ? row.lng : row.lng != null ? Number(row.lng) : null,
      updatedAt: row.updated_at != null ? Number(row.updated_at) : undefined,
    }
    if (location.companyName && location.address) {
      localStorage.setItem(COMPANY_LOCATION_STORAGE_KEY, JSON.stringify(location))
      window.dispatchEvent(new Event('company_location_updated'))
      return location
    }
    return null
  } catch (err) {
    console.warn('Neon DB fetchVendorCompanyLocation failed:', err)
    return null
  }
}

export async function saveVendorCompanyLocationInNeon(
  location: SavedCompanyLocation,
  accountKey?: string
): Promise<boolean> {
  const key = accountKey || getCurrentVendorAccountKey()
  try {
    await ensureVendorCompanySettingsTable()
    await sql`
      INSERT INTO vendor_company_settings (
        account_key, company_name, address, lat, lng, updated_at, saved_at
      ) VALUES (
        ${key},
        ${location.companyName},
        ${location.address},
        ${location.lat},
        ${location.lng},
        ${location.updatedAt ?? Date.now()},
        NOW()
      )
      ON CONFLICT (account_key) DO UPDATE SET
        company_name = EXCLUDED.company_name,
        address = EXCLUDED.address,
        lat = EXCLUDED.lat,
        lng = EXCLUDED.lng,
        updated_at = EXCLUDED.updated_at,
        saved_at = NOW()
    `
    return true
  } catch (err) {
    console.warn('Neon DB saveVendorCompanyLocation failed:', err)
    return false
  }
}

let vendorNotifTablesEnsured = false
async function ensureVendorNotificationTables() {
  if (vendorNotifTablesEnsured) return
  await sql`
    CREATE TABLE IF NOT EXISTS admin_notifications (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'INFO',
      sender_name TEXT DEFAULT 'Admin',
      sender_role TEXT DEFAULT 'ADMIN',
      recipient_group TEXT DEFAULT 'ALL',
      recipient_name TEXT DEFAULT 'All Admins & Vendors',
      is_read BOOLEAN DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS vendor_notification_reads (
      company_id TEXT NOT NULL,
      notification_id TEXT NOT NULL,
      read_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (company_id, notification_id)
    )
  `
  vendorNotifTablesEnsured = true
}

function getStoredVendorMeta(): { companyId: string; companyName: string } {
  const { companyId } = getStoredTenant()
  let companyName = 'Atharva Travels'
  try {
    const raw = sessionStorage.getItem('user')
    if (raw) {
      const u = JSON.parse(raw)
      if (u?.companyName) companyName = String(u.companyName)
    }
  } catch {}
  return { companyId, companyName }
}

export async function fetchVendorNotificationsFromNeon(params?: Record<string, any>) {
  await ensureVendorNotificationTables()
  const { companyId, companyName } = getStoredVendorMeta()
  const companyIdLower = companyId.toLowerCase()
  const companyNameLower = companyName.toLowerCase()
  const companyPrefixedId = `company_${companyIdLower}`
  const companyPrefixedName = `company: ${companyNameLower}`

  const [rows, readRows] = await Promise.all([
    sql`
      SELECT * FROM admin_notifications
      WHERE upper(coalesce(recipient_group, '')) IN ('COMPANIES', 'ALL_COMPANIES')
         OR lower(coalesce(recipient_group, '')) IN (${companyIdLower}, ${companyPrefixedId})
         OR lower(coalesce(recipient_name, '')) IN (${companyNameLower}, ${companyPrefixedName})
         OR (
           upper(coalesce(sender_role, '')) = 'COMPANY'
           AND lower(coalesce(sender_name, '')) = ${companyNameLower}
         )
      ORDER BY created_at DESC
      LIMIT 100
    `,
    sql`
      SELECT notification_id FROM vendor_notification_reads
      WHERE company_id = ${companyId}
    `,
  ])

  const readSet = new Set(readRows.map((r: any) => String(r.notification_id)))

  let list = rows.map((r: any) => {
    const isSentByMe =
      String(r.sender_role || '').toUpperCase() === 'VENDOR' &&
      String(r.sender_name || '').toLowerCase() === companyNameLower
    const isRead = isSentByMe || readSet.has(String(r.id))
    return {
      id: String(r.id),
      title: String(r.title || 'Notification'),
      message: String(r.message || ''),
      type: String(r.type || 'INFO').toUpperCase(),
      senderName: String(r.sender_name || 'Admin'),
      senderRole: String(r.sender_role || 'ADMIN').toUpperCase(),
      recipientGroup: String(r.recipient_group || 'ALL'),
      recipientName: String(r.recipient_name || 'All Admins & Vendors'),
      isSentByMe,
      isRead,
      createdAt:
        r.created_at instanceof Date
          ? r.created_at.toISOString()
          : String(r.created_at || new Date().toISOString()),
    }
  })

  const unreadCount = list.filter((n) => !n.isRead).length

  const typeFilter = String(params?.type || '').toUpperCase().trim()
  if (typeFilter === 'SENT_TO_ADMIN') {
    list = list.filter((n) => n.isSentByMe)
  } else if (typeFilter === 'FROM_ADMIN') {
    list = list.filter((n) => !n.isSentByMe)
  } else if (typeFilter && typeFilter !== 'ALL') {
    list = list.filter((n) => n.type === typeFilter)
  }

  if (String(params?.isRead || '').toLowerCase() === 'false') {
    list = list.filter((n) => !n.isRead)
  }

  const limit = Number(params?.limit) || 50
  return {
    data: list.slice(0, limit),
    total: String(params?.isRead || '').toLowerCase() === 'false' ? unreadCount : list.length,
    unreadCount,
  }
}

export async function sendVendorNotificationToAdminInNeon(payload: {
  title: string
  message: string
  type?: string
}) {
  await ensureVendorNotificationTables()
  const { companyId, companyName } = getStoredVendorMeta()
  const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const type = String(payload.type || 'INFO').toUpperCase()

  const rows = await sql`
    INSERT INTO admin_notifications (
      id, title, message, type, sender_name, sender_role, recipient_group, recipient_name, is_read, created_at
    ) VALUES (
      ${id},
      ${payload.title.trim()},
      ${payload.message.trim()},
      ${type},
      ${companyName},
      'COMPANY',
      'ADMIN',
      'All Admins',
      false,
      NOW()
    )
    RETURNING *
  `

  await sql`
    INSERT INTO vendor_notification_reads (company_id, notification_id)
    VALUES (${companyId}, ${id})
    ON CONFLICT (company_id, notification_id) DO NOTHING
  `

  const r: any = rows[0] || {}
  return {
    id: String(r.id || id),
    title: String(r.title || payload.title),
    message: String(r.message || payload.message),
    type,
    senderName: companyName,
    senderRole: 'VENDOR',
    recipientGroup: 'ADMIN',
    recipientName: 'All Admins',
    isSentByMe: true,
    isRead: true,
    createdAt: r.created_at || new Date().toISOString(),
  }
}

export async function markVendorNotificationReadInNeon(id: string) {
  await ensureVendorNotificationTables()
  const { companyId } = getStoredVendorMeta()
  await sql`
    INSERT INTO vendor_notification_reads (company_id, notification_id)
    VALUES (${companyId}, ${id})
    ON CONFLICT (company_id, notification_id) DO NOTHING
  `
  return { id, isRead: true }
}

export async function markAllVendorNotificationsReadInNeon() {
  await ensureVendorNotificationTables()
  const { companyId } = getStoredVendorMeta()
  const { data } = await fetchVendorNotificationsFromNeon({ limit: '100' })
  for (const n of data) {
    if (!n.isRead) {
      await sql`
        INSERT INTO vendor_notification_reads (company_id, notification_id)
        VALUES (${companyId}, ${n.id})
        ON CONFLICT (company_id, notification_id) DO NOTHING
      `
    }
  }
  return { success: true }
}

let adminChatTableEnsured = false
async function ensureAdminChatTable() {
  if (adminChatTableEnsured) return
  await sql`
    CREATE TABLE IF NOT EXISTS admin_chat_messages (
      id TEXT PRIMARY KEY,
      channel TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      sender_role TEXT DEFAULT 'VENDOR',
      recipient_name TEXT,
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `
  adminChatTableEnsured = true
}

export async function fetchVendorChatMessagesFromNeon(channel: string) {
  await ensureAdminChatTable()
  const { companyId } = getStoredVendorMeta()
  const safeChannel =
    channel === 'all-vendors' ? 'all-vendors' : `vendor-${companyId}`
  const rows = await sql`
    SELECT * FROM admin_chat_messages
    WHERE channel = ${safeChannel}
    ORDER BY created_at ASC
    LIMIT 200
  `
  return rows.map((r: any) => ({
    id: String(r.id),
    channel: String(r.channel),
    senderName: String(r.sender_name || 'Admin'),
    senderRole: String(r.sender_role || 'ADMIN'),
    recipientName: r.recipient_name ? String(r.recipient_name) : 'All',
    message: String(r.message || ''),
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at || new Date().toISOString()),
  }))
}

export async function sendVendorChatMessageInNeon(payload: {
  channel: string
  message: string
}) {
  await ensureAdminChatTable()
  const { companyId, companyName } = getStoredVendorMeta()
  const safeChannel =
    payload.channel === 'all-vendors' ? 'all-vendors' : `vendor-${companyId}`
  const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const recipientName = safeChannel === 'all-vendors' ? 'All Vendors & Admins' : 'Admin'

  const rows = await sql`
    INSERT INTO admin_chat_messages (
      id, channel, sender_name, sender_role, recipient_name, message, created_at
    ) VALUES (
      ${id},
      ${safeChannel},
      ${companyName},
      'VENDOR',
      ${recipientName},
      ${payload.message.trim()},
      NOW()
    )
    RETURNING *
  `
  const r: any = rows[0] || {}
  return {
    id: String(r.id || id),
    channel: safeChannel,
    senderName: companyName,
    senderRole: 'VENDOR',
    recipientName,
    message: String(r.message || payload.message),
    createdAt: r.created_at || new Date().toISOString(),
  }
}

export async function recordPortalAuditLogInNeon(entry: {
  action: string
  entityType: string
  entityId?: string
  reason?: string
  previousValue?: unknown
  newValue?: unknown
}) {
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT,
        actor_email TEXT,
        actor_role TEXT DEFAULT 'COMPANY',
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        reason TEXT,
        previous_value JSONB,
        new_value JSONB,
        ip_address TEXT DEFAULT 'Company Portal',
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `
    const id = `aud-cmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    let actorEmail = 'company@glidercabs.in'
    let actorId = getActiveCompanyId() || 'company'
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('user') || localStorage.getItem('company_user')
        if (raw) {
          const parsed = JSON.parse(raw)
          actorEmail = parsed?.email || parsed?.companyName || parsed?.name || actorEmail
          actorId = parsed?.id || actorId
        }
      } catch {}
    }
    await sql`
      INSERT INTO admin_audit_logs (
        id, actor_id, actor_email, actor_role, action, entity_type, entity_id,
        reason, previous_value, new_value, ip_address, created_at
      )
      VALUES (
        ${id},
        ${String(actorId)},
        ${String(actorEmail)},
        ${'COMPANY'},
        ${entry.action},
        ${entry.entityType},
        ${entry.entityId || ''},
        ${entry.reason || ''},
        ${entry.previousValue !== undefined ? JSON.stringify(entry.previousValue) : null}::jsonb,
        ${entry.newValue !== undefined ? JSON.stringify(entry.newValue) : null}::jsonb,
        ${'Company Portal'},
        NOW()
      )
    `
  } catch {
    // Non-blocking audit logging
  }
}

export async function fetchCompanyPortalFlagsFromNeon(
  companyId: string
): Promise<{ isActive: boolean; garageToGarageEnabled: boolean }> {
  if (!companyId) return { isActive: true, garageToGarageEnabled: false }
  try {
    await sql`ALTER TABLE companies ADD COLUMN IF NOT EXISTS garage_to_garage_enabled BOOLEAN DEFAULT false`.catch(() => {})
    const rows = await sql`
      SELECT is_active,
             COALESCE(is_archived, false) AS is_archived,
             COALESCE(garage_to_garage_enabled, false) AS garage_to_garage_enabled
      FROM companies
      WHERE id::text = ${companyId}
      LIMIT 1
    `
    if (!rows || rows.length === 0) {
      return { isActive: false, garageToGarageEnabled: false }
    }
    const row = rows[0] as any
    return {
      isActive: Boolean(row.is_active) && !Boolean(row.is_archived),
      garageToGarageEnabled: row.garage_to_garage_enabled === true,
    }
  } catch {
    return { isActive: true, garageToGarageEnabled: false }
  }
}

export async function isCompanyActiveInNeon(companyId: string): Promise<boolean> {
  if (!companyId) return true
  try {
    const rows = await sql`
      SELECT is_active, COALESCE(is_archived, false) AS is_archived
      FROM companies
      WHERE id::text = ${companyId}
      LIMIT 1
    `
    if (!rows || rows.length === 0) return false
    const row = rows[0] as any
    return Boolean(row.is_active) && !Boolean(row.is_archived)
  } catch {
    return true
  }
}

export async function getPlatformSettingsFromNeon(): Promise<Array<{ key: string; value: string }>> {
  try {
    const rows = await sql`SELECT key, value FROM platform_settings`
    return (rows as any[]).map((r) => ({
      key: String(r.key || ''),
      value: String(r.value || ''),
    }))
  } catch {
    return []
  }
}

export const COMPANY_RATE_CATEGORIES = [
  'Sedan',
  'Prime Sedan',
  'SUV',
  'Prime SUV',
  'Premier',
] as const

export type CompanyRateCategory = (typeof COMPANY_RATE_CATEGORIES)[number]

export interface CompanyRatesBundle {
  airportBaseFares: Record<CompanyRateCategory, number>
  packageRates: Record<
    CompanyRateCategory,
    { '4 hrs': number; '8 hrs': number; extraHr: number; extraKm: number }
  >
  outstationRates: Record<
    CompanyRateCategory,
    { perDay: number; extraKm: number; bata: number }
  >
  isCustomSaved: boolean
}

export async function fetchCompanyRatesForActiveCompanyFromNeon(
  companyId?: string
): Promise<CompanyRatesBundle> {
  const cid = (companyId || getActiveCompanyId() || '').trim()
  const airportBaseFares: CompanyRatesBundle['airportBaseFares'] = {
    Sedan: 900,
    'Prime Sedan': 1100,
    SUV: 1500,
    'Prime SUV': 1900,
    Premier: 2200,
  }
  const packageRates: CompanyRatesBundle['packageRates'] = {
    Sedan: { '4 hrs': 1000, '8 hrs': 1800, extraHr: 130, extraKm: 13 },
    'Prime Sedan': { '4 hrs': 1100, '8 hrs': 2100, extraHr: 140, extraKm: 14 },
    SUV: { '4 hrs': 1300, '8 hrs': 2600, extraHr: 160, extraKm: 16 },
    'Prime SUV': { '4 hrs': 1500, '8 hrs': 2800, extraHr: 180, extraKm: 18 },
    Premier: { '4 hrs': 1600, '8 hrs': 3100, extraHr: 210, extraKm: 21 },
  }
  const outstationRates: CompanyRatesBundle['outstationRates'] = {
    Sedan: { perDay: 3900, extraKm: 11, bata: 300 },
    'Prime Sedan': { perDay: 4200, extraKm: 13, bata: 300 },
    SUV: { perDay: 5100, extraKm: 16, bata: 300 },
    'Prime SUV': { perDay: 5700, extraKm: 18, bata: 300 },
    Premier: { perDay: 6600, extraKm: 21, bata: 300 },
  }

  let isCustomSaved = false
  try {
    const rows = await getPlatformSettingsFromNeon()
    for (const row of rows) {
      if (row.key === 'airportBaseFares' && row.value) {
        try {
          const p = JSON.parse(row.value)
          for (const cat of COMPANY_RATE_CATEGORIES) {
            const v = Number(p?.[cat])
            if (Number.isFinite(v) && v >= 0) airportBaseFares[cat] = v
          }
        } catch {}
      } else if (row.key === 'packageExtraRates' && row.value) {
        try {
          const p = JSON.parse(row.value)
          for (const cat of COMPANY_RATE_CATEGORIES) {
            if (!p?.[cat]) continue
            const p4 = Number(p[cat]['4 hrs'])
            const p8 = Number(p[cat]['8 hrs'])
            const eHr = Number(p[cat].extraHr)
            const eKm = Number(p[cat].extraKm)
            if (Number.isFinite(p4) && p4 >= 0) packageRates[cat]['4 hrs'] = p4
            if (Number.isFinite(p8) && p8 >= 0) packageRates[cat]['8 hrs'] = p8
            if (Number.isFinite(eHr) && eHr >= 0) packageRates[cat].extraHr = eHr
            if (Number.isFinite(eKm) && eKm >= 0) packageRates[cat].extraKm = eKm
          }
        } catch {}
      } else if (row.key === 'outstationExtraRates' && row.value) {
        try {
          const p = JSON.parse(row.value)
          for (const cat of COMPANY_RATE_CATEGORIES) {
            if (!p?.[cat]) continue
            const pDay = Number(p[cat].perDay)
            const eKm = Number(p[cat].extraKm)
            const bata = Number(p[cat].bata)
            if (Number.isFinite(pDay) && pDay >= 0) outstationRates[cat].perDay = pDay
            if (Number.isFinite(eKm) && eKm >= 0) outstationRates[cat].extraKm = eKm
            if (Number.isFinite(bata) && bata >= 0) outstationRates[cat].bata = bata
          }
        } catch {}
      }
    }

    if (cid) {
      const compRow = rows.find((r) => r.key === `companyRates:${cid}` && r.value)
      if (compRow) {
        try {
          const parsed = JSON.parse(compRow.value)
          for (const cat of COMPANY_RATE_CATEGORIES) {
            const rac = Number(parsed?.airportBaseFares?.[cat])
            if (Number.isFinite(rac) && rac >= 0) airportBaseFares[cat] = rac
            if (parsed?.packageRates?.[cat]) {
              const p4 = Number(parsed.packageRates[cat]['4 hrs'])
              const p8 = Number(parsed.packageRates[cat]['8 hrs'])
              const eHr = Number(parsed.packageRates[cat].extraHr)
              const eKm = Number(parsed.packageRates[cat].extraKm)
              if (Number.isFinite(p4) && p4 >= 0) packageRates[cat]['4 hrs'] = p4
              if (Number.isFinite(p8) && p8 >= 0) packageRates[cat]['8 hrs'] = p8
              if (Number.isFinite(eHr) && eHr >= 0) packageRates[cat].extraHr = eHr
              if (Number.isFinite(eKm) && eKm >= 0) packageRates[cat].extraKm = eKm
            }
            if (parsed?.outstationRates?.[cat]) {
              const pDay = Number(parsed.outstationRates[cat].perDay)
              const eKm = Number(parsed.outstationRates[cat].extraKm)
              const bata = Number(parsed.outstationRates[cat].bata)
              if (Number.isFinite(pDay) && pDay >= 0) outstationRates[cat].perDay = pDay
              if (Number.isFinite(eKm) && eKm >= 0) outstationRates[cat].extraKm = eKm
              if (Number.isFinite(bata) && bata >= 0) outstationRates[cat].bata = bata
            }
          }
          isCustomSaved = true
        } catch {}
      }
    }
  } catch {}

  return { airportBaseFares, packageRates, outstationRates, isCustomSaved }
}


