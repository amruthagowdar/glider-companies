import type { CorporateEmployee } from './neonClient'
import { computeEtsBaseFare } from './routing'

export type AutoRouteDirection = 'LOGIN' | 'LOGOUT' | 'BOTH'

export interface AutoRoutedStop {
  index: number
  id: string
  name: string
  phone: string
  address: string
  lat: number
  lng: number
  gender?: 'MALE' | 'FEMALE'
  pickupTime: string
  distanceFromHubKm: number
  corridorDetourKm: number
  corridorProgress: number
}

export interface AutoRoutedCabPlan {
  planId: string
  cabNumber: number
  direction: 'LOGIN' | 'LOGOUT'
  shiftTime: string
  vehicleType: 'SEDAN' | 'SUV'
  capacity: 3 | 6
  stops: AutoRoutedStop[]
  distanceKm: number
  etaMinutes: number
  baseFare: number
  platformFee: number
  convenienceFee: number
  totalFare: number
  corridorLabel: string
  hasNightWomenCompliance: boolean
}

export interface AutoRouteOptions {
  direction: AutoRouteDirection
  shiftTimeFilter?: string
  maxDetourKm?: number
  desiredSuvCount?: number | null
  desiredSedanCount?: number | null
}

const ROAD_FACTOR = 1.25

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinLng *
      sinLng
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function formatTimeDisplay(rawTime: string | undefined, fallback: string): string {
  const t = (rawTime || '').trim()
  if (!t) return fallback
  const ampmMatch = t.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (ampmMatch) {
    const h = String(parseInt(ampmMatch[1], 10)).padStart(2, '0')
    return `${h}:${ampmMatch[2]} ${ampmMatch[3].toUpperCase()}`
  }
  const h24Match = t.match(/^(\d{1,2}):(\d{2})$/)
  if (h24Match) {
    let h = parseInt(h24Match[1], 10)
    const m = h24Match[2]
    const period = h >= 12 ? 'PM' : 'AM'
    if (h > 12) h -= 12
    if (h === 0) h = 12
    return `${String(h).padStart(2, '0')}:${m} ${period}`
  }
  return t
}

function isNightTime(timeLabel: string): boolean {
  const match = timeLabel.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (!match) return false
  let h = parseInt(match[1], 10)
  const period = match[3].toUpperCase()
  if (period === 'PM' && h !== 12) h += 12
  if (period === 'AM' && h === 12) h = 0
  return h >= 20 || h < 6
}

/**
 * Computes perpendicular detour distance (km) from the straight corridor line
 * Anchor -> Hub, and normalized forward progress t in [0..1] (0 = Anchor, 1 = Hub).
 */
function corridorMetrics(
  point: { lat: number; lng: number },
  anchor: { lat: number; lng: number },
  hub: { lat: number; lng: number }
): { perpKm: number; t: number } {
  const kmPerDegLat = 111.32
  const kmPerDegLng = 111.32 * Math.cos((hub.lat * Math.PI) / 180)

  const ax = (anchor.lng - hub.lng) * kmPerDegLng
  const ay = (anchor.lat - hub.lat) * kmPerDegLat
  const px = (point.lng - hub.lng) * kmPerDegLng
  const py = (point.lat - hub.lat) * kmPerDegLat

  const lenSq = ax * ax + ay * ay
  if (lenSq < 0.0001) {
    return { perpKm: Math.hypot(px, py), t: 0 }
  }

  // Vector from Anchor to Hub is (-ax, -ay)
  const vx = -ax
  const vy = -ay
  const dx = px - ax
  const dy = py - ay

  const t = (dx * vx + dy * vy) / lenSq
  const len = Math.sqrt(lenSq)
  const perpKm = Math.abs(dx * vy - dy * vx) / len

  return { perpKm, t }
}

function clusterCorridor(
  employees: CorporateEmployee[],
  hubCoords: { lat: number; lng: number },
  direction: 'LOGIN' | 'LOGOUT',
  shiftTime: string,
  startingCabNumber: number,
  maxDetourKm: number,
  suvQuotaRef: { remaining: number | null },
  sedanQuotaRef: { remaining: number | null }
): AutoRoutedCabPlan[] {
  const remaining = employees.map((emp) => {
    const coords = {
      lat: Number(emp.lat) || hubCoords.lat,
      lng: Number(emp.lng) || hubCoords.lng,
    }
    return {
      emp,
      coords,
      distKm: haversineKm(hubCoords, coords),
    }
  })

  // Sort farthest first so each cab anchors on the outermost point
  remaining.sort((a, b) => b.distKm - a.distKm)

  const plans: AutoRoutedCabPlan[] = []
  let cabNumber = startingCabNumber

  while (remaining.length > 0) {
    const anchor = remaining.shift()!

    // Determine max capacity for this cab based on vendor's vehicle quotas (if specified)
    let allowSuv = true
    let allowSedan = true
    if (suvQuotaRef.remaining !== null && sedanQuotaRef.remaining !== null) {
      allowSuv = suvQuotaRef.remaining > 0
      allowSedan = sedanQuotaRef.remaining > 0
    } else if (suvQuotaRef.remaining !== null) {
      allowSuv = suvQuotaRef.remaining > 0
    } else if (sedanQuotaRef.remaining !== null) {
      allowSedan = sedanQuotaRef.remaining > 0
    }

    // Find all remaining employees strictly within ±maxDetourKm of Anchor -> Hub corridor
    // and moving forward (-0.05 <= t <= 1.05) with zero backtracking
    const onCorridor = remaining
      .map((cand, idx) => {
        const { perpKm, t } = corridorMetrics(cand.coords, anchor.coords, hubCoords)
        return { cand, idx, perpKm, t }
      })
      .filter((item) => item.perpKm <= maxDetourKm && item.t >= -0.05 && item.t <= 1.05)
      .sort((a, b) => a.perpKm - b.perpKm || a.t - b.t)

    // Decide cab size: SUV (up to 6) vs Sedan (up to 3)
    const maxExtraAllowed = !allowSuv && allowSedan ? 2 : 5
    const picked = onCorridor.slice(0, maxExtraAllowed)

    const clusterItems: Array<{
      emp: CorporateEmployee
      coords: { lat: number; lng: number }
      distKm: number
      perpKm: number
      t: number
    }> = [
      { ...anchor, perpKm: 0, t: 0 },
      ...picked.map((p) => ({
        ...p.cand,
        perpKm: p.perpKm,
        t: p.t,
      })),
    ]

    // Remove picked from remaining in reverse index order
    const pickedIndices = picked.map((p) => p.idx).sort((a, b) => b - a)
    for (const idx of pickedIndices) {
      remaining.splice(idx, 1)
    }

    let vehicleType: 'SEDAN' | 'SUV' = clusterItems.length > 3 ? 'SUV' : 'SEDAN'
    if (vehicleType === 'SUV' && !allowSuv && allowSedan) {
      vehicleType = 'SEDAN'
    } else if (vehicleType === 'SEDAN' && !allowSedan && allowSuv) {
      vehicleType = 'SUV'
    }

    if (vehicleType === 'SUV' && suvQuotaRef.remaining !== null) {
      suvQuotaRef.remaining = Math.max(0, suvQuotaRef.remaining - 1)
    } else if (vehicleType === 'SEDAN' && sedanQuotaRef.remaining !== null) {
      sedanQuotaRef.remaining = Math.max(0, sedanQuotaRef.remaining - 1)
    }

    const capacity: 3 | 6 = vehicleType === 'SUV' ? 6 : 3

    // Strictly order stops by forward corridor progression t:
    // LOGIN: t ascending (Anchor 0 -> Hub 1, never backtracking!)
    // LOGOUT: t descending (Hub 1 -> Anchor 0, never backtracking!)
    const orderedCluster = [...clusterItems].sort((a, b) =>
      direction === 'LOGIN' ? a.t - b.t : b.t - a.t
    )

    const stops: AutoRoutedStop[] = orderedCluster.map((item, idx) => ({
      index: idx + 1,
      id: item.emp.id,
      name: item.emp.name,
      phone: item.emp.phone,
      address: item.emp.address,
      lat: item.coords.lat,
      lng: item.coords.lng,
      gender: item.emp.gender,
      pickupTime: shiftTime,
      distanceFromHubKm: Number(item.distKm.toFixed(1)),
      corridorDetourKm: Number(item.perpKm.toFixed(1)),
      corridorProgress: Number(item.t.toFixed(2)),
    }))

    // Estimate road distance across all legs + hub
    let straightKm = 0
    if (direction === 'LOGIN') {
      for (let i = 0; i < stops.length - 1; i++) {
        straightKm += haversineKm(stops[i], stops[i + 1])
      }
      if (stops.length > 0) {
        straightKm += haversineKm(stops[stops.length - 1], hubCoords)
      }
    } else {
      if (stops.length > 0) {
        straightKm += haversineKm(hubCoords, stops[0])
      }
      for (let i = 0; i < stops.length - 1; i++) {
        straightKm += haversineKm(stops[i], stops[i + 1])
      }
    }

    const distanceKm = Math.max(1, Number((straightKm * ROAD_FACTOR).toFixed(1)))
    const etaMinutes = Math.max(10, Math.round(distanceKm * 2.2))
    const baseFare = computeEtsBaseFare(distanceKm, vehicleType)
    const platformFee = 5
    const convenienceFee = Math.round(baseFare * 0.06)
    const totalFare = baseFare + platformFee + convenienceFee

    const firstArea = stops[0]?.address?.split(',')[0]?.trim() || 'Corridor'
    const hasNightWomenCompliance =
      isNightTime(shiftTime) && stops.some((s) => s.gender === 'FEMALE')

    plans.push({
      planId: `ai-cab-${direction}-${shiftTime}-${cabNumber}-${Date.now()}`,
      cabNumber,
      direction,
      shiftTime,
      vehicleType,
      capacity,
      stops,
      distanceKm,
      etaMinutes,
      baseFare,
      platformFee,
      convenienceFee,
      totalFare,
      corridorLabel: firstArea,
      hasNightWomenCompliance,
    })
    cabNumber += 1
  }

  return plans
}

export function generateAiAutoRoutes(
  employees: CorporateEmployee[],
  hubCoords: { lat: number; lng: number },
  options: AutoRouteOptions
): AutoRoutedCabPlan[] {
  if (!employees || employees.length === 0) return []

  const maxDetourKm = options.maxDetourKm ?? 2
  const suvQuotaRef = {
    remaining: options.desiredSuvCount != null ? Math.max(0, options.desiredSuvCount) : null,
  }
  const sedanQuotaRef = {
    remaining: options.desiredSedanCount != null ? Math.max(0, options.desiredSedanCount) : null,
  }

  const directions: Array<'LOGIN' | 'LOGOUT'> =
    options.direction === 'BOTH' ? ['LOGIN', 'LOGOUT'] : [options.direction]

  const allPlans: AutoRoutedCabPlan[] = []
  let cabCounter = 1

  for (const dir of directions) {
    const buckets = new Map<string, CorporateEmployee[]>()

    for (const emp of employees) {
      const rawTime = dir === 'LOGIN' ? emp.loginTime : emp.logoutTime
      const label = formatTimeDisplay(rawTime, dir === 'LOGIN' ? '09:00 AM' : '06:00 PM')

      if (
        options.shiftTimeFilter &&
        options.shiftTimeFilter !== 'ALL' &&
        label !== options.shiftTimeFilter
      ) {
        continue
      }

      const list = buckets.get(label) || []
      list.push(emp)
      buckets.set(label, list)
    }

    const sortedTimes = Array.from(buckets.keys()).sort()
    for (const shiftTime of sortedTimes) {
      const group = buckets.get(shiftTime) || []
      const cabPlans = clusterCorridor(
        group,
        hubCoords,
        dir,
        shiftTime,
        cabCounter,
        maxDetourKm,
        suvQuotaRef,
        sedanQuotaRef
      )
      allPlans.push(...cabPlans)
      cabCounter += cabPlans.length
    }
  }

  return allPlans
}
