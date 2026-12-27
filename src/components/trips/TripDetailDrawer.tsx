import React, { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Drawer } from '../ui/Modal'
import { StatusBadge, PaymentBadge } from '../ui/StatusBadge'
import { TripStatusTimeline } from '../ui/TripStatusTimeline'
import { formatCurrency, formatDateTime, canDeleteTrip } from '../../lib/utils'
import { vendorApi } from '../../lib/api'
import { fetchTripLiveDetailsFromNeon } from '../../lib/neonClient'
import toast from 'react-hot-toast'
import {
  fetchOSRMRoute,
  resolveExactMapCoords,
  animateMarkerSmoothly,
  calculateRouteDistanceKm,
  isTripPostBoarding,
  isTripLiveActive,
  buildGoogleMapsLiveUrl,
} from '../../lib/routing'
import { loadGoogleMaps } from '../../lib/googleMaps'
import type { Trip } from '../../types'
import {
  User,
  Phone,
  MapPin,
  Calendar,
  Clock,
  Car,
  Receipt,
  FileText,
  Navigation,
  Compass,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Radio,
  Zap,
  AlertCircle,
  TrendingUp,
} from 'lucide-react'

interface TripDetailDrawerProps {
  trip: Trip | null
  isOpen: boolean
  onClose: () => void
  onDelete?: (trip: Trip) => void
}

function isAsDirectedDrop(drop?: string, dropLat?: number, dropLng?: number): boolean {
  if (dropLat != null && dropLng != null && Number.isFinite(dropLat) && Number.isFinite(dropLng)) {
    return false
  }
  const clean = String(drop || '').trim().toLowerCase()
  return !clean || clean === 'as directed' || clean === 'n/a' || clean === '-'
}

export const TripDetailDrawer: React.FC<TripDetailDrawerProps> = ({
  trip,
  isOpen,
  onClose,
  onDelete,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<any>(null)
  const routeLayerRef = useRef<any>(null)
  const driverMarkerRef = useRef<any>(null)
  const liveLegPolylineRef = useRef<any>(null)
  const pickupCoordsRef = useRef<{ lat: number; lng: number } | null>(null)
  const dropCoordsRef = useRef<{ lat: number; lng: number } | null>(null)
  const polylineBoundsRef = useRef<any>(null)

  const queryClient = useQueryClient()
  const [liveTrip, setLiveTrip] = useState<Trip | null>(trip)
  const [isPushing, setIsPushing] = useState(false)

  useEffect(() => {
    setLiveTrip(trip)
  }, [trip])

  // Poll live trip timeline, boarding progress, and driver GPS while drawer is open
  useEffect(() => {
    if (!isOpen || !trip?.id) return
    let active = true
    const sync = async () => {
      const fresh = await fetchTripLiveDetailsFromNeon(trip.id)
      if (active && fresh) setLiveTrip(fresh)
    }
    sync()
    const id = setInterval(sync, 2000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [isOpen, trip?.id])
  const [searchSeconds, setSearchSeconds] = useState(0)
  const [selectedBoost, setSelectedBoost] = useState<number | null>(null)
  const [customBoost, setCustomBoost] = useState<string>('')
  const [isUpdatingFare, setIsUpdatingFare] = useState(false)
  const [showBoostPanel, setShowBoostPanel] = useState(false)

  // Track elapsed search seconds when searching for driver
  useEffect(() => {
    if (!isOpen || !trip || trip.tripStatus !== 'SEARCHING_DRIVER') {
      setSearchSeconds(0)
      return
    }

    const localPushed = localStorage.getItem(`glide_pushed_${trip.id}`)
    const notesMatch = trip.notes?.match(/\[PushedAt:\s*([^\]]+)\]/)
    let startTime = Date.now()

    if (localPushed) {
      startTime = Number(localPushed)
    } else if (notesMatch) {
      const parsed = new Date(notesMatch[1]).getTime()
      if (!isNaN(parsed)) startTime = parsed
    } else if (trip.updatedAt) {
      const parsed = new Date(trip.updatedAt).getTime()
      if (!isNaN(parsed)) startTime = parsed
    } else {
      localStorage.setItem(`glide_pushed_${trip.id}`, Date.now().toString())
    }

    const calcElapsed = () => Math.max(0, Math.floor((Date.now() - startTime) / 1000))
    setSearchSeconds(calcElapsed())

    const interval = setInterval(() => {
      setSearchSeconds(calcElapsed())
    }, 1000)

    return () => clearInterval(interval)
  }, [isOpen, trip?.id, trip?.tripStatus, trip?.updatedAt, trip?.notes])

  const [routeStats, setRouteStats] = useState<{
    distanceKm: number
    durationMins: number
    isLoading: boolean
  }>({
    distanceKm: 0,
    durationMins: 0,
    isLoading: true,
  })

  // Initialize and update Google Map with Google Routes API road routing
  useEffect(() => {
    if (!isOpen || !trip) {
      if (routeLayerRef.current) {
        ;(routeLayerRef.current as any[]).forEach((item) => item?.setMap?.(null))
        routeLayerRef.current = null
      }
      liveLegPolylineRef.current?.setMap?.(null)
      liveLegPolylineRef.current = null
      pickupCoordsRef.current = null
      dropCoordsRef.current = null
      mapInstanceRef.current = null
      polylineBoundsRef.current = null
      return
    }

    let isMounted = true
    setRouteStats({ distanceKm: 0, durationMins: 0, isLoading: true })

    const timer = setTimeout(async () => {
      if (!mapContainerRef.current || !isMounted) return
      const maps = await loadGoogleMaps()
      if (!isMounted || !mapContainerRef.current) return

      const hasDrop = !isAsDirectedDrop(trip.drop, trip.dropLat, trip.dropLng)
      const pickupInfo = await resolveExactMapCoords(
        maps,
        trip.pickup,
        trip.pickupLat,
        trip.pickupLng
      )
      const dropInfo = hasDrop
        ? await resolveExactMapCoords(
            maps,
            trip.drop,
            trip.dropLat,
            trip.dropLng
          )
        : pickupInfo
      if (!isMounted || !mapContainerRef.current) return
      pickupCoordsRef.current = { lat: pickupInfo.lat, lng: pickupInfo.lng }
      dropCoordsRef.current = hasDrop ? { lat: dropInfo.lat, lng: dropInfo.lng } : null

      if (!mapInstanceRef.current) {
        const map = new maps.Map(mapContainerRef.current, {
          center: { lat: pickupInfo.lat, lng: pickupInfo.lng },
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
        })
        new maps.TrafficLayer().setMap(map)
        mapInstanceRef.current = map
      }

      const map = mapInstanceRef.current
      if (!map) return

      if (Array.isArray(routeLayerRef.current)) {
        routeLayerRef.current.forEach((item: any) => item?.setMap?.(null))
      }
      const overlays: any[] = []
      routeLayerRef.current = overlays

      const infoWindow = new maps.InfoWindow()

      const notesStr = String(trip.notes || '')
      const tl: any = trip.statusTimeline || {}
      const isLogoutShift =
        String(tl.shiftType || '').toUpperCase() === 'LOGOUT' ||
        notesStr.toUpperCase().includes('[SHIFT: LOGOUT]')
      const isEscortTrip =
        Boolean(tl.hasEscort) ||
        notesStr.toUpperCase().includes('[ESCORT: YES]')

      const etsStops = isETS ? (trip.statusTimeline?.boardingStops || []) : []
      let routeWaypoints: { lat: number; lng: number }[] = [
        { lat: pickupInfo.lat, lng: pickupInfo.lng },
        { lat: dropInfo.lat, lng: dropInfo.lng },
      ]

      if (etsStops.length > 0) {
        if (isLogoutShift || isEscortTrip) {
          const companyPt = isLogoutShift ? pickupInfo : dropInfo
          const companyLabel = isLogoutShift ? trip.pickup : trip.drop
          const companyMarker = new maps.Marker({
            position: { lat: companyPt.lat, lng: companyPt.lng },
            map,
            title: `Company Office: ${companyLabel}`,
            icon: {
              path: maps.SymbolPath.CIRCLE,
              scale: 9,
              fillColor: isEscortTrip ? '#d97706' : '#059669',
              fillOpacity: 1,
              strokeColor: '#ffffff',
              strokeWeight: 2,
            },
          })
          companyMarker.addListener('click', () => {
            infoWindow.setContent(
              `<div style="font-size:12px;color:#0f172a;max-width:240px;"><b>🏢 Company Office</b><br/>${companyLabel}</div>`
            )
            infoWindow.open(map, companyMarker)
          })
          overlays.push(companyMarker)
        }

        const resolvedStops = await Promise.all(
          etsStops.map((s) =>
            resolveExactMapCoords(
              maps,
              s.address || (isLogoutShift ? trip.drop : trip.pickup),
              s.lat,
              s.lng
            )
          )
        )
        if (!isMounted || !mapContainerRef.current) return
        resolvedStops.forEach((pt, idx) => {
          const stop = etsStops[idx]
          const isBoarded = stop.status === 'Boarded'
          const stopMarker = new maps.Marker({
            position: { lat: pt.lat, lng: pt.lng },
            map,
            title: `#${idx + 1} ${stop.name}`,
            label: {
              text: String(idx + 1),
              color: '#ffffff',
              fontSize: '11px',
              fontWeight: 'bold',
            },
            icon: {
              path: maps.SymbolPath.CIRCLE,
              scale: 10,
              fillColor: isBoarded ? '#059669' : '#0284c7',
              fillOpacity: 1,
              strokeColor: '#ffffff',
              strokeWeight: 2,
            },
          })
          stopMarker.addListener('click', () => {
            infoWindow.setContent(
              `<div style="font-size:12px;color:#0f172a;max-width:240px;"><b>#${idx + 1} ${stop.name}</b> (${stop.status})<br/>${stop.address || (isLogoutShift ? trip.drop : trip.pickup)}${stop.pickupTime && !isLogoutShift ? `<br/>Pickup: ${stop.pickupTime}` : ''}</div>`
            )
            infoWindow.open(map, stopMarker)
          })
          overlays.push(stopMarker)
        })
        if (isLogoutShift) {
          routeWaypoints = isEscortTrip
            ? [
                { lat: pickupInfo.lat, lng: pickupInfo.lng },
                ...resolvedStops.map((p) => ({ lat: p.lat, lng: p.lng })),
                { lat: pickupInfo.lat, lng: pickupInfo.lng },
              ]
            : [
                { lat: pickupInfo.lat, lng: pickupInfo.lng },
                ...resolvedStops.map((p) => ({ lat: p.lat, lng: p.lng })),
              ]
        } else {
          routeWaypoints = isEscortTrip
            ? [
                { lat: dropInfo.lat, lng: dropInfo.lng },
                ...resolvedStops.map((p) => ({ lat: p.lat, lng: p.lng })),
                { lat: dropInfo.lat, lng: dropInfo.lng },
              ]
            : [
                ...resolvedStops.map((p) => ({ lat: p.lat, lng: p.lng })),
                { lat: dropInfo.lat, lng: dropInfo.lng },
              ]
        }
      } else {
        const pickupMarker = new maps.Marker({
          position: { lat: pickupInfo.lat, lng: pickupInfo.lng },
          map,
          title: `${trip.passengerName} (Pickup)`,
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#059669',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
        })
        pickupMarker.addListener('click', () => {
          infoWindow.setContent(
            `<div style="font-size:12px;color:#0f172a;max-width:240px;"><b>🟢 Pickup: ${trip.passengerName}</b><br/>${trip.pickup}</div>`
          )
          infoWindow.open(map, pickupMarker)
        })
        overlays.push(pickupMarker)
      }

      if (hasDrop && !(etsStops.length > 0 && isLogoutShift)) {
        const dropMarker = new maps.Marker({
          position: { lat: dropInfo.lat, lng: dropInfo.lng },
          map,
          title: dropInfo.displayName,
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#e11d48',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
        })
        dropMarker.addListener('click', () => {
          infoWindow.setContent(
            `<div style="font-size:12px;color:#0f172a;max-width:240px;"><b>🏁 Drop: ${dropInfo.displayName}</b><br/>${trip.drop}</div>`
          )
          infoWindow.open(map, dropMarker)
        })
        overlays.push(dropMarker)
      }

      if (!hasDrop && etsStops.length === 0) {
        const rawTrail: any[] = Array.isArray(tl?.gpsTrail) ? tl.gpsTrail : []
        const validTrail = rawTrail
          .map((pt) => ({ lat: Number(pt?.lat), lng: Number(pt?.lng) }))
          .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng))

        const bounds = new maps.LatLngBounds()
        bounds.extend({ lat: pickupInfo.lat, lng: pickupInfo.lng })

        if (validTrail.length > 0) {
          const rawPath = [{ lat: pickupInfo.lat, lng: pickupInfo.lng }, ...validTrail]
          const trailCoords =
            rawPath.length <= 4
              ? await fetchOSRMRoute(rawPath)
              : rawPath.map((pt) => [pt.lat, pt.lng] as [number, number])
          if (!isMounted) return
          const trailPath = trailCoords.map(([lat, lng]) => ({ lat, lng }))
          const drivenPolyline = new maps.Polyline({
            path: trailPath,
            geodesic: true,
            strokeColor: '#059669',
            strokeOpacity: 0.92,
            strokeWeight: 5,
            map,
          })
          overlays.push(drivenPolyline)
          trailPath.forEach((pt) => bounds.extend(pt))

          const isDone = ['COMPLETED', 'TRIP_COMPLETED'].includes(
            String(trip.tripStatus || '').toUpperCase()
          )
          if (isDone) {
            const endPt = validTrail[validTrail.length - 1]
            const endMarker = new maps.Marker({
              position: endPt,
              map,
              title: 'Actual Trip End (As Directed)',
              icon: {
                path: maps.SymbolPath.CIRCLE,
                scale: 8,
                fillColor: '#e11d48',
                fillOpacity: 1,
                strokeColor: '#ffffff',
                strokeWeight: 2,
              },
            })
            overlays.push(endMarker)
          }

          const drivenKm = calculateRouteDistanceKm(
            trailPath.map((pt) => [pt.lat, pt.lng] as [number, number])
          )
          const recordedKm = Number((trip as any).actualDistanceKm || 0)
          const finalKm = Math.max(drivenKm, recordedKm)
          setRouteStats({
            distanceKm: Number(finalKm.toFixed(1)),
            durationMins: Math.max(2, Math.round((finalKm / 34) * 60)),
            isLoading: false,
          })
        } else {
          setRouteStats({ distanceKm: 0, durationMins: 0, isLoading: false })
        }

        if (driverMarkerRef.current) {
          driverMarkerRef.current.setMap(null)
          driverMarkerRef.current = null
        }

        if (liveTrip?.driverLat != null && liveTrip?.driverLng != null) {
          const driverMarker = new maps.Marker({
            position: { lat: liveTrip.driverLat, lng: liveTrip.driverLng },
            map,
            title: `${liveTrip.driverName || 'Assigned Driver'} (${liveTrip.vehicleRegNo || 'Live'})`,
            label: { text: '🚖', fontSize: '18px' },
          })
          driverMarker.addListener('click', () => {
            infoWindow.setContent(
              `<div style="font-size:12px;color:#0f172a;max-width:220px;"><b>🚖 ${liveTrip.driverName || 'Driver'}</b><br/>${liveTrip.vehicleRegNo || ''}${liveTrip.driverLocationAt ? `<br/><span style="color:#64748b">Live: ${formatDateTime(liveTrip.driverLocationAt)}</span>` : ''}</div>`
            )
            infoWindow.open(map, driverMarker)
          })
          driverMarkerRef.current = driverMarker
          overlays.push(driverMarker)
          bounds.extend({ lat: liveTrip.driverLat, lng: liveTrip.driverLng })
        }

        polylineBoundsRef.current = bounds
        if (validTrail.length > 0 || (liveTrip?.driverLat != null && liveTrip?.driverLng != null)) {
          map.fitBounds(bounds, 35)
        } else {
          map.setCenter({ lat: pickupInfo.lat, lng: pickupInfo.lng })
          map.setZoom(14)
        }
        return
      }

      const roadCoords = await fetchOSRMRoute(routeWaypoints)

      if (!isMounted) return

      const distKm = calculateRouteDistanceKm(roadCoords)
      const durationMins = Math.max(12, Math.round((distKm / 34) * 60))
      setRouteStats({
        distanceKm: Number(distKm.toFixed(1)),
        durationMins,
        isLoading: false,
      })

      const path = roadCoords.map(([lat, lng]) => ({ lat, lng }))
      const polyline = new maps.Polyline({
        path,
        geodesic: true,
        strokeColor: '#0284c7',
        strokeOpacity: 0.9,
        strokeWeight: 5,
        map,
      })
      overlays.push(polyline)

      if (driverMarkerRef.current) {
        driverMarkerRef.current.setMap(null)
        driverMarkerRef.current = null
      }
      if (liveTrip?.driverLat != null && liveTrip?.driverLng != null) {
        const driverMarker = new maps.Marker({
          position: { lat: liveTrip.driverLat, lng: liveTrip.driverLng },
          map,
          title: `${liveTrip.driverName || 'Assigned Driver'} (${liveTrip.vehicleRegNo || 'Live'})`,
          label: { text: '🚖', fontSize: '18px' },
        })
        driverMarker.addListener('click', () => {
          infoWindow.setContent(
            `<div style="font-size:12px;color:#0f172a;max-width:220px;"><b>🚖 ${liveTrip.driverName || 'Driver'}</b><br/>${liveTrip.vehicleRegNo || ''}${liveTrip.driverLocationAt ? `<br/><span style="color:#64748b">Live: ${formatDateTime(liveTrip.driverLocationAt)}</span>` : ''}</div>`
          )
          infoWindow.open(map, driverMarker)
        })
        driverMarkerRef.current = driverMarker
        overlays.push(driverMarker)
      }

      const bounds = new maps.LatLngBounds()
      path.forEach((pt) => bounds.extend(pt))
      if (liveTrip?.driverLat != null && liveTrip?.driverLng != null) {
        bounds.extend({ lat: liveTrip.driverLat, lng: liveTrip.driverLng })
      }
      polylineBoundsRef.current = bounds
      map.fitBounds(bounds, 35)
    }, 250)

    return () => {
      isMounted = false
      clearTimeout(timer)
    }
  }, [trip?.id, isOpen])

  // Smoothly update live driver riding position marker and live leg route on each 2s poll
  useEffect(() => {
    const map = mapInstanceRef.current
    const maps = (window as any)?.google?.maps
    if (!isOpen || !map || !maps || !liveTrip) return
    let active = true

    if (liveTrip.driverLat != null && liveTrip.driverLng != null) {
      const pos = { lat: liveTrip.driverLat, lng: liveTrip.driverLng }
      if (driverMarkerRef.current) {
        animateMarkerSmoothly(driverMarkerRef.current, pos, 1600)
      } else {
        driverMarkerRef.current = new maps.Marker({
          position: pos,
          map,
          title: `${liveTrip.driverName || 'Assigned Driver'} (${liveTrip.vehicleRegNo || 'Live'})`,
          label: { text: '🚖', fontSize: '18px' },
        })
      }

      if (isTripLiveActive(liveTrip) && pickupCoordsRef.current) {
        const postBoarding = isTripPostBoarding(liveTrip)
        const target = postBoarding ? dropCoordsRef.current : pickupCoordsRef.current
        if (!target) {
          if (liveLegPolylineRef.current) {
            liveLegPolylineRef.current.setMap(null)
            liveLegPolylineRef.current = null
          }
          return
        }
        fetchOSRMRoute([pos, target]).then((legCoords) => {
          if (!active || !mapInstanceRef.current) return
          const legPath = legCoords.map(([lat, lng]) => ({ lat, lng }))
          const strokeColor = postBoarding ? '#10b981' : '#f59e0b'
          if (liveLegPolylineRef.current) {
            liveLegPolylineRef.current.setOptions({ strokeColor })
            liveLegPolylineRef.current.setPath(legPath)
          } else {
            liveLegPolylineRef.current = new maps.Polyline({
              path: legPath,
              geodesic: true,
              strokeColor,
              strokeOpacity: 0.95,
              strokeWeight: 5,
              map,
            })
          }
          const legKm = calculateRouteDistanceKm(legCoords)
          const legMins = Math.max(2, Math.round((legKm / 34) * 60))
          setRouteStats({
            distanceKm: Number(legKm.toFixed(1)),
            durationMins: legMins,
            isLoading: false,
          })
        })
      } else if (liveLegPolylineRef.current) {
        liveLegPolylineRef.current.setMap(null)
        liveLegPolylineRef.current = null
      }
    }

    return () => {
      active = false
    }
  }, [
    isOpen,
    liveTrip?.driverLat,
    liveTrip?.driverLng,
    liveTrip?.driverName,
    liveTrip?.vehicleRegNo,
    liveTrip?.tripStatus,
    liveTrip?.boardedAt,
  ])

  const handleCenterRoute = () => {
    if (mapInstanceRef.current && polylineBoundsRef.current) {
      mapInstanceRef.current.fitBounds(polylineBoundsRef.current, 35)
    }
  }

  if (!trip) return null

  const googleMapsUrl = buildGoogleMapsLiveUrl(liveTrip || trip)

  // Parse financial breakdown (Option A: Platform Fee fixed ₹5, Convenience Fee 6% added on top)
  const getFinancialBreakdown = (currentTrip: Trip) => {
    const rawNotes = currentTrip.notes || ''
    const total = Number(currentTrip.tripAmount) || 0

    const baseMatch = rawNotes.match(/Agreed Base Fare:\s*₹?(\d+)/i) || rawNotes.match(/Agreed Fare:\s*₹?(\d+)/i)
    const platformMatch = rawNotes.match(/Platform Fee:\s*\+?₹?(\d+)/i)
    const convMatch = rawNotes.match(/Convenience Fee[^:]*:\s*\+?₹?(\d+)/i)
    const totalMatch = rawNotes.match(/Total Fare:\s*₹?(\d+)/i)

    if (baseMatch && platformMatch && convMatch) {
      const baseFare = Number(baseMatch[1])
      const platformFee = Number(platformMatch[1])
      const convenienceFee = Number(convMatch[1])
      const totalAmount = totalMatch ? Number(totalMatch[1]) : (baseFare + platformFee + convenienceFee)
      return { baseFare, platformFee, convenienceFee, totalAmount }
    }

    if (total > 0) {
      const platformFee = 5
      const baseFare = Math.max(0, Math.round((total - platformFee) / 1.06))
      const convenienceFee = Math.round(baseFare * 0.06)
      const totalAmount = total
      return { baseFare, platformFee, convenienceFee, totalAmount }
    }

    return { baseFare: 0, platformFee: 5, convenienceFee: 0, totalAmount: 0 }
  }

  // Extract clean vendor notes (removing system tags and internal bracketed metadata)
  const extractCleanVendorNotes = (rawNotes?: string) => {
    if (!rawNotes) return ''
    const cleaned = rawNotes
      .replace(/ETS\s+(LOGIN|LOGOUT)\s+Shift/gi, '')
      .replace(/\[Vehicle:[^\]]+\]/gi, '')
      .replace(/\[Model Year:[^\]]+\]/gi, '')
      .replace(/Hub:[^\[]+/gi, '')
      .replace(/\[Escort Guard:[^\]]+\]/gi, '')
      .replace(/\[Security Escort Guard:[^\]]+\]/gi, '')
      .replace(/\[Agreed Base Fare:[^\]]+\]/gi, '')
      .replace(/\[Agreed Fare:[^\]]+\]/gi, '')
      .replace(/\[Platform Fee:[^\]]+\]/gi, '')
      .replace(/\[Convenience Fee[^\]]+\]/gi, '')
      .replace(/\[Total Fare:[^\]]+\]/gi, '')
      .replace(/\[PushedAt:[^\]]+\]/gi, '')
      .replace(/\[Status:[^\]]+\]/gi, '')
      .replace(/\[Toll & Parking:[^\]]+\]/gi, '')
      .replace(/\[Toll Receipt:[^\]]+\]/gi, '')
      .replace(/\[Parking Receipt:[^\]]+\]/gi, '')
      .replace(/Created via Atharva Travels Vendor Portal/gi, '')
      .replace(/\|/g, '')
      .trim()
    return cleaned
  }

  const financials = getFinancialBreakdown(trip)
  const vendorNotesClean = extractCleanVendorNotes(trip.notes)
  const modelYearMatch = trip.notes?.match(/\[Model Year:\s*([^\]]+)\]/i)
  const modelYear = modelYearMatch ? modelYearMatch[1].trim() : null
  const isETS = trip.serviceType === 'ETS' || String(trip.tripNo || '').startsWith('ETS-')

  const handlePushToDriver = async () => {
    if (!trip) return
    setIsPushing(true)
    try {
      const now = new Date().toISOString()
      const existingNotes = trip.notes || ''
      const updatedNotes = existingNotes.includes('[PushedAt:')
        ? existingNotes.replace(/\[PushedAt:[^\]]+\]/, `[PushedAt: ${now}]`)
        : `${existingNotes} [PushedAt: ${now}]`.trim()

      await vendorApi.updateTrip(trip.id, { tripStatus: 'SEARCHING_DRIVER', notes: updatedNotes })
      localStorage.setItem(`glide_pushed_${trip.id}`, Date.now().toString())
      setSearchSeconds(0)
      trip.tripStatus = 'SEARCHING_DRIVER'
      trip.notes = updatedNotes
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['trips'] })
      queryClient.invalidateQueries({ queryKey: ['wallet'] })
      queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] })
      toast.success(`Trip ${trip.tripNo} pushed to driver pool. Searching for nearby available drivers...`, {
        icon: '📡',
        duration: 4000,
      })
    } catch (err) {
      console.error('Failed to push to driver:', err)
      toast.error('Could not push to driver. Please try again.')
    } finally {
      setIsPushing(false)
    }
  }

  const handleApplyFareBoost = async (addedAmount: number) => {
    if (!trip || addedAmount <= 0) return
    setIsUpdatingFare(true)
    try {
      const current = getFinancialBreakdown(trip)
      const newBaseFare = current.baseFare + addedAmount
      const newConvFee = Math.round(newBaseFare * 0.06)
      const platformFee = 5
      const newTotalFare = newBaseFare + platformFee + newConvFee

      let notes = trip.notes || ''
      if (notes.includes('Agreed Base Fare:')) {
        notes = notes
          .replace(/\[Agreed Base Fare:\s*₹?\d+\]/gi, `[Agreed Base Fare: ₹${newBaseFare}]`)
          .replace(/\[Convenience Fee[^:]*:\s*\+?₹?\d+\]/gi, `[Convenience Fee (6%): +₹${newConvFee}]`)
          .replace(/\[Total Fare:\s*₹?\d+\]/gi, `[Total Fare: ₹${newTotalFare}]`)
      } else {
        notes = `${notes} [Agreed Base Fare: ₹${newBaseFare}] [Platform Fee: +₹5] [Convenience Fee (6%): +₹${newConvFee}] [Total Fare: ₹${newTotalFare}]`.trim()
      }

      const now = new Date().toISOString()
      notes = notes.includes('[PushedAt:')
        ? notes.replace(/\[PushedAt:[^\]]+\]/, `[PushedAt: ${now}]`)
        : `${notes} [PushedAt: ${now}]`.trim()

      await vendorApi.updateTrip(trip.id, {
        tripAmount: newTotalFare,
        notes,
        tripStatus: 'SEARCHING_DRIVER',
      })

      localStorage.setItem(`glide_pushed_${trip.id}`, Date.now().toString())
      setSearchSeconds(0)
      setSelectedBoost(null)
      setCustomBoost('')

      trip.tripAmount = newTotalFare
      trip.notes = notes

      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['trips'] })
      queryClient.invalidateQueries({ queryKey: ['wallet'] })
      queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] })

      toast.success(
        `Fare increased by +₹${addedAmount}! New Total: ₹${newTotalFare} (Agreed: ₹${newBaseFare}, Conv (6%): ₹${newConvFee}). Re-broadcasted to drivers.`,
        { icon: '⚡', duration: 5000 }
      )
    } catch (err) {
      console.error('Failed to update trip fare:', err)
      toast.error('Could not update fare. Please try again.')
    } finally {
      setIsUpdatingFare(false)
    }
  }

  const activeBoostAmount = customBoost ? Math.max(0, Number(customBoost) || 0) : (selectedBoost || 0)
  const previewBaseFare = financials.baseFare + activeBoostAmount
  const previewConvFee = Math.round(previewBaseFare * 0.06)
  const previewPlatformFee = 5
  const previewTotalFare = previewBaseFare + previewPlatformFee + previewConvFee

  return (
    <Drawer isOpen={isOpen} onClose={onClose} title={`Trip ${trip.tripNo}`} width="w-[520px]">
      <div className="space-y-5">
        {/* Header Badges & Push to Driver Button */}
        <div className="flex items-center justify-between pb-3 border-b border-sky-100">
          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-md ${
                isETS ? 'bg-indigo-100 text-indigo-800 border border-indigo-200' : 'bg-sky-100 text-sky-800'
              }`}
            >
              {isETS ? 'ETS' : trip.serviceType}
            </span>
            <StatusBadge status={(liveTrip || trip).tripStatus} />
          </div>
          <div className="flex items-center gap-2">
            <PaymentBadge status={(liveTrip || trip).paymentStatus} />
            {['PENDING', 'CONFIRMED', 'TRIP_CREATED', 'SEARCHING_DRIVER'].includes(
              String((liveTrip || trip).tripStatus || '').toUpperCase()
            ) &&
              !(liveTrip || trip).driverId && (
              <button
                type="button"
                onClick={handlePushToDriver}
                disabled={isPushing || (liveTrip || trip).tripStatus === 'SEARCHING_DRIVER'}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer ${
                  (liveTrip || trip).tripStatus === 'SEARCHING_DRIVER'
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white shadow-amber-500/25'
                }`}
                title={
                  (liveTrip || trip).tripStatus === 'SEARCHING_DRIVER'
                    ? 'Currently broadcasting to driver app'
                    : 'Push trip to driver pool'
                }
              >
                <Radio
                  className={`w-3.5 h-3.5 ${
                    (liveTrip || trip).tripStatus === 'SEARCHING_DRIVER' ? 'animate-pulse text-amber-700' : 'text-white'
                  }`}
                />
                <span>{(liveTrip || trip).tripStatus === 'SEARCHING_DRIVER' ? 'Searching Driver...' : 'Push to Driver'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Searching Driver Broadcast Banner & 2-Minute Fare Boost Panel */}
        {(liveTrip || trip).tripStatus === 'SEARCHING_DRIVER' && (
          <div className="p-4 bg-gradient-to-b from-amber-50/90 via-orange-50/50 to-white rounded-2xl border border-amber-300 shadow-xs space-y-3.5 animate-in fade-in">
            {/* Header: Status + Elapsed Timer */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 font-bold text-amber-950 text-xs sm:text-sm">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
                </span>
                <span>Searching for Nearby Drivers</span>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-mono font-bold text-xs border border-amber-200">
                <Clock className="w-3.5 h-3.5 text-amber-700" />
                <span>
                  {Math.floor(searchSeconds / 60)
                    .toString()
                    .padStart(2, '0')}
                  :
                  {(searchSeconds % 60).toString().padStart(2, '0')}
                </span>
              </div>
            </div>

            {/* 2-Minute Inactivity Notification */}
            {searchSeconds >= 120 ? (
              <div className="p-3 bg-amber-100/90 rounded-xl border border-amber-300/80 flex items-start gap-2.5 text-xs text-amber-950">
                <AlertCircle className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">No driver accepted in 2 minutes!</p>
                  <p className="text-amber-800 text-[11px] mt-0.5 leading-relaxed">
                    Trip has been broadcasting for over 2 minutes without an acceptance. Increase the trip fare below to incentivize nearby drivers to accept immediately.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between text-[11px] text-amber-800 bg-amber-50/80 px-3 py-1.5 rounded-lg border border-amber-200/60">
                <span>Broadcasting live on driver app ({Math.max(0, 120 - searchSeconds)}s until 2-min prompt)</span>
                <span className="font-bold text-amber-900">Incentive Boost Available</span>
              </div>
            )}

            {/* Fare Boost Options (Always visible when searching) */}
            <div className="pt-2 border-t border-amber-200/70 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-600" />
                    <span>Select Trip Fare Incentive:</span>
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium">Adds to Agreed Base Fare</span>
                </div>

                {/* Preset Increments & Custom Fare Input */}
                <div className="flex flex-wrap items-center gap-2">
                  {[20, 30, 50, 100].map((amt) => {
                    const isSelected = selectedBoost === amt && !customBoost
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          setSelectedBoost(amt)
                          setCustomBoost('')
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500 text-white border-amber-600 shadow-xs scale-105'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-amber-300 hover:bg-amber-50/50'
                        }`}
                      >
                        + ₹{amt}
                      </button>
                    )
                  })}

                  {/* Custom Fare Input */}
                  <div className="flex items-center gap-1 bg-white px-2.5 py-1 rounded-xl border border-slate-200 focus-within:border-amber-500 focus-within:ring-1 focus-within:ring-amber-500">
                    <span className="text-xs font-bold text-slate-500">+ ₹</span>
                    <input
                      type="number"
                      min="1"
                      placeholder="Custom"
                      value={customBoost}
                      onChange={(e) => {
                        setCustomBoost(e.target.value)
                        setSelectedBoost(null)
                      }}
                      className="w-16 text-xs font-bold text-slate-800 outline-none bg-transparent"
                    />
                  </div>
                </div>

                {/* Dynamic Fare Recalculation Preview Box */}
                {activeBoostAmount > 0 && (
                  <div className="p-3 bg-white/95 rounded-xl border border-amber-300 text-xs space-y-1.5 shadow-2xs animate-in fade-in">
                    <div className="flex justify-between items-center text-slate-600">
                      <span>New Agreed Base Fare:</span>
                      <span className="font-bold text-slate-900">
                        {formatCurrency(financials.baseFare)} →{' '}
                        <span className="text-amber-700">{formatCurrency(previewBaseFare)}</span>{' '}
                        <span className="text-[10px] text-emerald-600 font-semibold">(+₹{activeBoostAmount})</span>
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-slate-500 text-[11px]">
                      <span>Platform Fee (fixed):</span>
                      <span className="font-semibold text-slate-700">+ ₹5</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-600">
                      <span>Convenience Fee (6% of base):</span>
                      <span className="font-bold text-slate-900">
                        + {formatCurrency(previewConvFee)}{' '}
                        <span className="text-[10px] text-slate-400 font-normal">
                          (+₹{previewConvFee - financials.convenienceFee})
                        </span>
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex justify-between items-center font-bold text-sm">
                      <span className="text-slate-900">New Total Trip Fare:</span>
                      <span className="text-emerald-700 text-base font-extrabold">
                        {formatCurrency(previewTotalFare)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleApplyFareBoost(activeBoostAmount)}
                      disabled={isUpdatingFare}
                      className="w-full mt-2.5 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-60"
                    >
                      <Zap className="w-3.5 h-3.5 fill-current" />
                      <span>
                        {isUpdatingFare
                          ? 'Updating Fare & Re-broadcasting...'
                          : `Update Fare to ${formatCurrency(previewTotalFare)} & Re-broadcast`}
                      </span>
                    </button>
                  </div>
                )}
              </div>
          </div>
        )}

        {/* Live Tracking Map */}
        <div className="card p-4 space-y-3 border-sky-200 shadow-sm bg-gradient-to-b from-white to-slate-50/50">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-900 uppercase tracking-wider">
              <Navigation className="w-4 h-4 text-sky-700" />
              <span>Live Tracking</span>
            </div>
            {(liveTrip || trip).driverLat != null && (liveTrip || trip).driverLng != null && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
                Driver Live GPS
              </span>
            )}
          </div>

          {/* Interactive Leaflet Road Map */}
          <div className="relative rounded-xl overflow-hidden border border-slate-200 shadow-inner bg-slate-900">
            <div ref={mapContainerRef} className="h-60 w-full z-0" />

            {/* Live Metrics Floating Pill */}
            <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 bg-slate-900/90 backdrop-blur-md px-2.5 py-1.5 rounded-lg border border-slate-700/80 shadow-lg text-[11px] text-white">
              <Compass className="w-3.5 h-3.5 text-sky-400" />
              {routeStats.isLoading ? (
                <span className="text-slate-300">Calculating road route...</span>
              ) : isAsDirectedDrop(trip.drop, trip.dropLat, trip.dropLng) && routeStats.distanceKm <= 0 ? (
                <span className="text-emerald-300 font-medium">Pickup Only • As Directed</span>
              ) : (
                <span>
                  <b className="text-sky-300">{routeStats.distanceKm} km</b>
                  <span className="text-slate-400 mx-1">•</span>
                  <span className="text-emerald-300">~{routeStats.durationMins} mins</span>
                </span>
              )}
            </div>

            {/* Quick Action Map Overlay Controls */}
            <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
              <button
                onClick={handleCenterRoute}
                title="Fit road route to screen"
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 backdrop-blur-md shadow-md transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                title="Open this route in Google Maps"
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold shadow-md transition-colors"
              >
                <span>GMaps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Turn-by-Turn Waypoints Info */}
          <div className="space-y-2 pt-1 text-xs">
            {isETS && (liveTrip || trip).statusTimeline?.boardingStops?.length ? (
              (liveTrip || trip).statusTimeline!.boardingStops!.map((stop, idx) => (
                <div key={idx} className="flex items-start gap-2.5">
                  <span className="w-4 h-4 rounded-full bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center mt-0.5 flex-shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sky-900 text-[11px]">
                      {stop.name} {stop.pickupTime ? `• ${stop.pickupTime}` : ''}
                    </p>
                    <p className="text-slate-800 text-xs font-medium leading-relaxed">
                      {stop.address || trip.pickup}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="flex items-start gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 mt-1 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-emerald-800 text-[11px]">
                    {isETS ? 'Employee Pickup Location' : 'Customer Pickup Location'}
                  </p>
                  <p className="text-slate-800 text-xs font-medium leading-relaxed">{trip.pickup}</p>
                </div>
              </div>
            )}
            <div className="w-0.5 h-3 bg-sky-200 ml-1" />
            <div className="flex items-start gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 mt-1 flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-rose-800 text-[11px]">
                  {isETS ? 'Employee Drop Destination' : 'Customer Drop Destination'}
                </p>
                <p className="text-slate-800 text-xs font-medium leading-relaxed">{trip.drop}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Driver & Vehicle (Assigned Fleet) */}
        <div className="card p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-900 uppercase tracking-wider">
            <Car className="w-4 h-4 text-sky-700" />
            <span>Assigned Fleet</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-slate-500">Driver Name:</p>
              <p className="font-semibold text-slate-800">
                {(liveTrip || trip).driverName || 'Not Assigned'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Driver Contact:</p>
              {(liveTrip || trip).driverPhone ? (
                <a
                  href={`tel:${(liveTrip || trip).driverPhone}`}
                  className="font-semibold text-sky-800 hover:underline flex items-center gap-1"
                >
                  <Phone className="w-3 h-3 text-sky-700" />
                  <span>{(liveTrip || trip).driverPhone}</span>
                </a>
              ) : (
                <p className="font-semibold text-slate-400">Not Assigned</p>
              )}
            </div>
            <div>
              <p className="text-slate-500">Vehicle:</p>
              <p className="font-semibold text-slate-800">
                {(liveTrip || trip).vehicleRegNo || 'Not Assigned'}
              </p>
            </div>
            {modelYear && (
              <div>
                <p className="text-slate-500">Vehicle Model Year:</p>
                <span className="font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded text-[11px] border border-slate-200 inline-block mt-0.5">
                  {modelYear}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Passenger / Employee Information */}
        <div className="card p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-900 uppercase tracking-wider">
            <User className="w-4 h-4 text-sky-700" />
            <span>{isETS ? 'Employee Details' : 'Customer Details'}</span>
          </div>
          <p className="font-semibold text-slate-800 text-base">{trip.passengerName}</p>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Phone className="w-3.5 h-3.5 text-slate-400" />
            <a href={`tel:${trip.passengerPhone}`} className="hover:text-sky-800 underline">
              {trip.passengerPhone}
            </a>
          </div>
        </div>

        {/* Schedule */}
        <div className="card p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-900 uppercase tracking-wider">
            <Calendar className="w-4 h-4 text-sky-700" />
            <span>Schedule</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-700">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{trip.scheduledDate}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{trip.scheduledTime}</span>
            </div>
          </div>
        </div>

        {/* Financial & Payment Breakdown - Unfrozen */}
        <div className="card p-4 sm:p-5 bg-slate-50/80 rounded-2xl border border-sky-200/90 space-y-3 text-xs shadow-xs">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <Receipt className="w-4 h-4 text-emerald-600" />
              <span>Financial & Payment Breakdown</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
              Active • Escrow Secured
            </span>
          </div>

          <div className="space-y-2 text-slate-600 pt-1">
            <div className="flex justify-between items-center text-slate-700">
              <span>Agreed Trip Fare:</span>
              <span className="font-bold text-slate-900 text-xs sm:text-sm">{formatCurrency(financials.baseFare)}</span>
            </div>
            <div className="flex justify-between items-center text-slate-600">
              <span className="flex items-center gap-1">
                Platform Fee:
                <span className="text-[10px] text-slate-400 font-normal">(fixed)</span>
              </span>
              <span className="font-semibold text-slate-800">+ {formatCurrency(financials.platformFee)}</span>
            </div>
            <div className="flex justify-between items-center text-slate-600">
              <span className="flex items-center gap-1">
                Convenience Fee (6%):
                <span className="text-[10px] text-slate-400 font-normal">(6% of agreed fare)</span>
              </span>
              <span className="font-semibold text-slate-800">+ {formatCurrency(financials.convenienceFee)}</span>
            </div>
            {(() => {
              const extraAmt = Number(trip.notes?.match(/\[Toll & Parking:\s*₹?(\d+(?:\.\d+)?)\]/i)?.[1] || 0)
              return (
                <>
                  {extraAmt > 0 && (
                    <div className="flex justify-between items-center text-slate-600">
                      <span>Toll & Parking:</span>
                      <span className="font-semibold text-slate-800">+ {formatCurrency(extraAmt)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center font-bold text-emerald-700 pt-2.5 border-t border-slate-200 text-sm sm:text-base">
                    <span>Total Trip Fare:</span>
                    <span className="text-emerald-700 font-extrabold">{formatCurrency(financials.totalAmount + extraAmt)}</span>
                  </div>
                </>
              )
            })()}
          </div>
          <p className="text-[11px] text-slate-500 pt-0.5">
            Wallet escrow debited and held in secure settlement for driver payout upon trip completion.
          </p>
        </div>

        {/* Vendor Notes */}
        <div className="card p-4 space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-slate-700">
            <FileText className="w-3.5 h-3.5 text-slate-500" />
            <span>Notes / Instructions</span>
          </div>
          {vendorNotesClean ? (
            <p className="text-slate-800 font-medium whitespace-pre-wrap">{vendorNotesClean}</p>
          ) : (
            <p className="text-slate-400 italic text-[11px]">No additional notes or instructions provided by vendor.</p>
          )}
        </div>

        {/* Driver Toll & Parking Receipts */}
        {(() => {
          const tollImg = trip.notes?.match(/\[Toll Receipt:\s*(data:image\/[^;\]]+;base64,[^\]]+)\]/i)?.[1]
          const parkingImg = trip.notes?.match(/\[Parking Receipt:\s*(data:image\/[^;\]]+;base64,[^\]]+)\]/i)?.[1]
          const extraAmt = trip.notes?.match(/\[Toll & Parking:\s*₹?(\d+(?:\.\d+)?)\]/i)?.[1]
          if (!tollImg && !parkingImg && !extraAmt) return null
          return (
            <div className="card p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between font-semibold text-slate-700">
                <span>Toll & Parking Receipts</span>
                {extraAmt && (
                  <span className="text-emerald-700 font-bold">+ ₹{extraAmt}</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {tollImg && (
                  <a href={tollImg} target="_blank" rel="noreferrer" className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">Toll Receipt</span>
                    <img src={tollImg} alt="Toll Receipt" className="w-full h-32 object-cover rounded-lg border border-slate-200" />
                  </a>
                )}
                {parkingImg && (
                  <a href={parkingImg} target="_blank" rel="noreferrer" className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-600">Parking Receipt</span>
                    <img src={parkingImg} alt="Parking Receipt" className="w-full h-32 object-cover rounded-lg border border-slate-200" />
                  </a>
                )}
              </div>
            </div>
          )
        })()}

        {/* Status Timeline */}
        <div className="card p-4 space-y-3">
          <h4 className="text-xs font-semibold text-sky-900 uppercase tracking-wider">
            Status History Timeline
          </h4>
          <TripStatusTimeline
            trip={liveTrip || trip}
            history={(liveTrip || trip).statusHistory || []}
            currentStatus={(liveTrip || trip).tripStatus}
          />
        </div>

        {/* Footer Actions with Close and Delete */}
        <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary text-xs py-2 px-4 font-semibold"
            >
              Close
            </button>
            {onDelete && canDeleteTrip(trip) && (
              <button
                type="button"
                onClick={() => onDelete(trip)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 flex items-center gap-1.5 transition-colors shadow-2xs"
                title="Delete this Trip"
              >
                <Trash2 className="w-3.5 h-3.5 text-red-600" />
                <span>Delete</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-400 text-right">
            Created on {formatDateTime(trip.createdAt)}
          </p>
        </div>
      </div>
    </Drawer>
  )
}
