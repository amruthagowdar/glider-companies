import React, { useEffect, useRef, useState } from 'react'
import { Modal } from '../ui/Modal'
import { loadGoogleMaps } from '../../lib/googleMaps'
import {
  fetchOSRMRoute,
  resolveExactMapCoords,
  animateMarkerSmoothly,
  calculateRouteDistanceKm,
  isTripPostBoarding,
  isTripLiveActive,
  buildGoogleMapsLiveUrl,
} from '../../lib/routing'
import { fetchTripLiveDetailsFromNeon } from '../../lib/neonClient'
import type { Trip } from '../../types'
import { Compass, ExternalLink, MapPin } from 'lucide-react'

interface TripRouteMapModalProps {
  trip: Trip | null
  onClose: () => void
}

function isAsDirectedDrop(drop?: string, dropLat?: number, dropLng?: number): boolean {
  if (dropLat != null && dropLng != null && Number.isFinite(dropLat) && Number.isFinite(dropLng)) {
    return false
  }
  const clean = String(drop || '').trim().toLowerCase()
  return !clean || clean === 'as directed' || clean === 'n/a' || clean === '-'
}

export const TripRouteMapModal: React.FC<TripRouteMapModalProps> = ({
  trip,
  onClose,
}) => {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<any>(null)
  const driverMarkerRef = useRef<any>(null)
  const liveLegPolylineRef = useRef<any>(null)
  const pickupCoordsRef = useRef<{ lat: number; lng: number } | null>(null)
  const dropCoordsRef = useRef<{ lat: number; lng: number } | null>(null)
  const [liveTrip, setLiveTrip] = useState<Trip | null>(trip)
  const [stats, setStats] = useState<{
    distanceKm: number
    durationMins: number
    loading: boolean
  }>({ distanceKm: 0, durationMins: 0, loading: true })

  useEffect(() => {
    setLiveTrip(trip)
  }, [trip])

  useEffect(() => {
    if (!trip?.id) return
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
  }, [trip?.id])

  useEffect(() => {
    if (!trip) {
      mapInstanceRef.current = null
      driverMarkerRef.current = null
      liveLegPolylineRef.current?.setMap?.(null)
      liveLegPolylineRef.current = null
      pickupCoordsRef.current = null
      dropCoordsRef.current = null
      return
    }
    let active = true
    setStats({ distanceKm: 0, durationMins: 0, loading: true })

    const timer = setTimeout(async () => {
      if (!mapRef.current || !active) return
      const maps = await loadGoogleMaps()
      if (!active || !mapRef.current) return

      const hasDrop = !isAsDirectedDrop(trip.drop, trip.dropLat, trip.dropLng)
      const pickup = await resolveExactMapCoords(
        maps,
        trip.pickup,
        trip.pickupLat,
        trip.pickupLng
      )
      const drop = hasDrop
        ? await resolveExactMapCoords(
            maps,
            trip.drop,
            trip.dropLat,
            trip.dropLng
          )
        : pickup
      if (!active || !mapRef.current) return
      pickupCoordsRef.current = { lat: pickup.lat, lng: pickup.lng }
      dropCoordsRef.current = hasDrop ? { lat: drop.lat, lng: drop.lng } : null

      const map = new maps.Map(mapRef.current, {
        center: { lat: pickup.lat, lng: pickup.lng },
        zoom: 14,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
      })
      mapInstanceRef.current = map

      new maps.Marker({
        position: { lat: pickup.lat, lng: pickup.lng },
        map,
        title: `Pickup: ${trip.pickup}`,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#059669',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
        },
      })

      if (hasDrop) {
        new maps.Marker({
          position: { lat: drop.lat, lng: drop.lng },
          map,
          title: `Drop: ${trip.drop}`,
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#e11d48',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
        })
      }

      const notesStr = String(trip.notes || '')
      const tl: any = (trip as any).statusTimeline || {}
      const isEtsEscort =
        String(trip.serviceType || '').toUpperCase() === 'ETS' &&
        (Boolean(tl.hasEscort) || notesStr.toUpperCase().includes('[ESCORT: YES]'))
      const isLogout =
        String(tl.shiftType || '').toUpperCase() === 'LOGOUT' ||
        notesStr.toUpperCase().includes('[SHIFT: LOGOUT]')
      const compCoordsMatch = notesStr.match(/\[CompanyCoords:\s*([-\d.]+)\s*,\s*([-\d.]+)\]/i)
      const compAddr = String(
        tl.companyAddress || (isLogout ? trip.pickup : trip.drop) || ''
      )
      const compLat = tl.companyLat != null
        ? Number(tl.companyLat)
        : compCoordsMatch
          ? Number(compCoordsMatch[1])
          : undefined
      const compLng = tl.companyLng != null
        ? Number(tl.companyLng)
        : compCoordsMatch
          ? Number(compCoordsMatch[2])
          : undefined
      const compCoords = isEtsEscort
        ? await resolveExactMapCoords(
            maps,
            compAddr || (isLogout ? trip.pickup : trip.drop),
            compLat ?? (isLogout ? trip.pickupLat : trip.dropLat),
            compLng ?? (isLogout ? trip.pickupLng : trip.dropLng)
          )
        : null

      const routeWaypoints = isEtsEscort && compCoords
        ? isLogout
          ? [
              { lat: compCoords.lat, lng: compCoords.lng },
              { lat: drop.lat, lng: drop.lng },
              { lat: compCoords.lat, lng: compCoords.lng },
            ]
          : [
              { lat: compCoords.lat, lng: compCoords.lng },
              { lat: pickup.lat, lng: pickup.lng },
              { lat: compCoords.lat, lng: compCoords.lng },
            ]
        : [
            { lat: pickup.lat, lng: pickup.lng },
            { lat: drop.lat, lng: drop.lng },
          ]

      if (isEtsEscort && compCoords) {
        new maps.Marker({
          position: { lat: compCoords.lat, lng: compCoords.lng },
          map,
          title: `Company (Escort Pickup & Return): ${compAddr}`,
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: '#d97706',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
        })
      }

      if (!hasDrop && !isEtsEscort) {
        const rawTrail: any[] = Array.isArray(tl?.gpsTrail) ? tl.gpsTrail : []
        const validTrail = rawTrail
          .map((pt) => ({ lat: Number(pt?.lat), lng: Number(pt?.lng) }))
          .filter((pt) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng))

        const bounds = new maps.LatLngBounds()
        bounds.extend({ lat: pickup.lat, lng: pickup.lng })

        if (validTrail.length > 0) {
          const rawPath = [{ lat: pickup.lat, lng: pickup.lng }, ...validTrail]
          const trailCoords =
            rawPath.length >= 2 && rawPath.length <= 25
              ? await fetchOSRMRoute(rawPath)
              : rawPath.map((pt) => [pt.lat, pt.lng] as [number, number])
          if (!active) return
          const trailPath = trailCoords.map(([lat, lng]) => ({ lat, lng }))
          new maps.Polyline({
            path: trailPath,
            geodesic: true,
            strokeColor: '#059669',
            strokeOpacity: 0.92,
            strokeWeight: 5,
            map,
          })
          trailPath.forEach((pt) => bounds.extend(pt))

          const isDone = ['COMPLETED', 'TRIP_COMPLETED'].includes(
            String(trip.tripStatus || '').toUpperCase()
          )
          if (isDone) {
            const endPt = validTrail[validTrail.length - 1]
            new maps.Marker({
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
          }

          const drivenKm = calculateRouteDistanceKm(
            trailPath.map((pt) => [pt.lat, pt.lng] as [number, number])
          )
          const recordedKm = Number((trip as any).actualDistanceKm || 0)
          const finalKm = Math.max(drivenKm, recordedKm)
          setStats({
            distanceKm: Number(finalKm.toFixed(1)),
            durationMins: Math.max(2, Math.round((finalKm / 34) * 60)),
            loading: false,
          })
        } else if (
          liveTrip?.driverLat != null &&
          liveTrip?.driverLng != null
        ) {
          const drvPt = { lat: liveTrip.driverLat, lng: liveTrip.driverLng }
          const d2pCoords = await fetchOSRMRoute([drvPt, pickup])
          if (!active) return
          const d2pPath = d2pCoords.map(([lat, lng]) => ({ lat, lng }))
          if (d2pPath.length >= 2) {
            liveLegPolylineRef.current = new maps.Polyline({
              path: d2pPath,
              geodesic: true,
              strokeColor: '#f59e0b',
              strokeOpacity: 0.95,
              strokeWeight: 5,
              map,
            })
            d2pPath.forEach((pt) => bounds.extend(pt))
            const legKm = calculateRouteDistanceKm(d2pCoords)
            setStats({
              distanceKm: Number(legKm.toFixed(1)),
              durationMins: Math.max(2, Math.round((legKm / 34) * 60)),
              loading: false,
            })
          } else {
            setStats({ distanceKm: 0, durationMins: 0, loading: false })
          }
        } else {
          setStats({ distanceKm: 0, durationMins: 0, loading: false })
        }

        if (liveTrip?.driverLat != null && liveTrip?.driverLng != null) {
          const dPos = { lat: liveTrip.driverLat, lng: liveTrip.driverLng }
          driverMarkerRef.current = new maps.Marker({
            position: dPos,
            map,
            title: `${liveTrip.driverName || 'Assigned Driver'} (${liveTrip.vehicleRegNo || 'Live'})`,
            label: { text: '🚖', fontSize: '18px' },
          })
          bounds.extend(dPos)
        }

        if (validTrail.length > 0 || (liveTrip?.driverLat != null && liveTrip?.driverLng != null)) {
          map.fitBounds(bounds, 40)
        } else {
          map.setCenter({ lat: pickup.lat, lng: pickup.lng })
          map.setZoom(14)
        }
        return
      }

      const roadCoords = await fetchOSRMRoute(routeWaypoints)
      if (!active) return

      const distKm = calculateRouteDistanceKm(roadCoords)
      const durationMins = Math.max(12, Math.round((distKm / 34) * 60))
      setStats({
        distanceKm: Number(distKm.toFixed(1)),
        durationMins,
        loading: false,
      })

      const path = roadCoords.map(([lat, lng]) => ({ lat, lng }))
      new maps.Polyline({
        path,
        geodesic: true,
        strokeColor: '#0284c7',
        strokeOpacity: 0.9,
        strokeWeight: 5,
        map,
      })

      const bounds = new maps.LatLngBounds()
      path.forEach((pt) => bounds.extend(pt))
      if (liveTrip?.driverLat != null && liveTrip?.driverLng != null) {
        const dPos = { lat: liveTrip.driverLat, lng: liveTrip.driverLng }
        driverMarkerRef.current = new maps.Marker({
          position: dPos,
          map,
          title: `${liveTrip.driverName || 'Assigned Driver'} (${liveTrip.vehicleRegNo || 'Live'})`,
          label: { text: '🚖', fontSize: '18px' },
        })
        bounds.extend(dPos)
      }
      map.fitBounds(bounds, 40)
    }, 200)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [trip?.id])

  useEffect(() => {
    const map = mapInstanceRef.current
    const maps = (window as any)?.google?.maps
    if (!trip || !map || !maps || !liveTrip) return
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
          setStats({
            distanceKm: Number(legKm.toFixed(1)),
            durationMins: legMins,
            loading: false,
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
    trip?.id,
    liveTrip?.driverLat,
    liveTrip?.driverLng,
    liveTrip?.driverName,
    liveTrip?.vehicleRegNo,
    liveTrip?.tripStatus,
    liveTrip?.boardedAt,
  ])

  if (!trip) return null

  const googleMapsUrl = buildGoogleMapsLiveUrl(liveTrip || trip)

  return (
    <Modal
      isOpen={!!trip}
      onClose={onClose}
      title={`Route • ${trip.tripNo}`}
      size="xl"
    >
      <div className="space-y-4">
        <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
          <div ref={mapRef} className="h-[440px] w-full" />
          <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-white shadow-lg">
            <Compass className="w-3.5 h-3.5 text-sky-400" />
            {stats.loading ? (
              <span className="text-slate-300">Calculating route...</span>
            ) : isAsDirectedDrop(trip.drop, trip.dropLat, trip.dropLng) && stats.distanceKm <= 0 ? (
              <span className="text-emerald-300 font-medium">Pickup Only • As Directed</span>
            ) : (
              <span>
                <b className="text-sky-300">{stats.distanceKm} km</b>
                <span className="text-slate-400 mx-1.5">•</span>
                <span className="text-emerald-300">ETA ~{stats.durationMins} mins</span>
              </span>
            )}
          </div>
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="absolute top-3 right-3 z-10 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md transition-colors"
          >
            <span>Open in Google Maps</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {(() => {
          const notesStr = String(trip.notes || '')
          const tl: any = (trip as any).statusTimeline || {}
          const isEtsEscort =
            String(trip.serviceType || '').toUpperCase() === 'ETS' &&
            (Boolean(tl.hasEscort) || notesStr.toUpperCase().includes('[ESCORT: YES]'))
          const isLogout =
            String(tl.shiftType || '').toUpperCase() === 'LOGOUT' ||
            notesStr.toUpperCase().includes('[SHIFT: LOGOUT]')
          const compAddr = String(
            tl.companyAddress || (isLogout ? trip.pickup : trip.drop) || 'Company Office'
          )
          if (isEtsEscort) {
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                  <p className="font-bold text-amber-800 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    1. Escort Pickup (Company)
                  </p>
                  <p className="text-slate-800 font-medium">{compAddr}</p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                  <p className="font-bold text-emerald-800 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    {isLogout ? '2. Employee Drop' : '2. Employee Pickup'}
                  </p>
                  <p className="text-slate-800 font-medium">{isLogout ? trip.drop : trip.pickup}</p>
                </div>
                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1">
                  <p className="font-bold text-rose-800 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    {isLogout ? '3. Escort Return (Company)' : '3. Company Drop'}
                  </p>
                  <p className="text-slate-800 font-medium">{compAddr}</p>
                </div>
              </div>
            )
          }
          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                <p className="font-bold text-emerald-800 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  Pickup Location
                </p>
                <p className="text-slate-800 font-medium">{trip.pickup}</p>
              </div>
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1">
                <p className="font-bold text-rose-800 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  Drop Location
                </p>
                <p className="text-slate-800 font-medium">{trip.drop || 'As Directed'}</p>
              </div>
            </div>
          )
        })()}
      </div>
    </Modal>
  )
}
