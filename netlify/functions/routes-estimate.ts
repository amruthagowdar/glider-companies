import { neon } from '@neondatabase/serverless'

export async function handler(event: any) {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
      body: '',
    }
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Method not allowed' }),
    }
  }

  const apiKey = process.env.GOOGLE_ROUTES_API_KEY
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'GOOGLE_ROUTES_API_KEY is not configured on the server' }),
    }
  }

  try {
    const body = JSON.parse(event.body || '{}')
    let origin = body.origin
    let destination = body.destination

    // Secure booking-based lookup: retrieve original vendor-selected coordinates from NeonDB
    if (body.bookingId && body.calculationType) {
      const dbUrl = process.env.DATABASE_URL
      if (!dbUrl) {
        return {
          statusCode: 500,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: 'DATABASE_URL is not configured on the server' }),
        }
      }

      const sql = neon(dbUrl)
      const rows = await sql`
        SELECT id, driver_id, pickup_lat, pickup_lng, drop_lat, drop_lng
        FROM trips
        WHERE id::text = ${String(body.bookingId)} OR trip_no = ${String(body.bookingId)}
        LIMIT 1
      `
      if (!rows || rows.length === 0) {
        return {
          statusCode: 404,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: 'Booking not found' }),
        }
      }

      const trip = rows[0]
      if (body.calculationType === 'driver_to_pickup') {
        if (typeof body.driverLatitude !== 'number' || typeof body.driverLongitude !== 'number') {
          return {
            statusCode: 400,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ error: 'Valid driverLatitude and driverLongitude are required' }),
          }
        }
        if (trip.pickup_lat == null || trip.pickup_lng == null) {
          return {
            statusCode: 409,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ error: 'Pickup coordinates are missing for this booking' }),
          }
        }
        origin = { latitude: body.driverLatitude, longitude: body.driverLongitude }
        destination = { latitude: Number(trip.pickup_lat), longitude: Number(trip.pickup_lng) }
      } else if (body.calculationType === 'pickup_to_drop') {
        if (trip.pickup_lat == null || trip.pickup_lng == null || trip.drop_lat == null || trip.drop_lng == null) {
          return {
            statusCode: 409,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ error: 'Pickup or drop coordinates are missing for this booking' }),
          }
        }
        origin = { latitude: Number(trip.pickup_lat), longitude: Number(trip.pickup_lng) }
        destination = { latitude: Number(trip.drop_lat), longitude: Number(trip.drop_lng) }
      } else {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: 'Invalid calculationType' }),
        }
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
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Valid origin and destination { latitude, longitude } are required' }),
      }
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

    const data = await res.json()
    if (!res.ok) {
      return {
        statusCode: res.status,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: data?.error?.message || 'Google Routes API error' }),
      }
    }

    const route = data?.routes?.[0]
    if (!route) {
      return {
        statusCode: 404,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'No route found between the specified coordinates' }),
      }
    }

    const distanceMeters = Number(route.distanceMeters || 0)
    const durationSeconds = parseInt(String(route.duration || '0s').replace('s', ''), 10) || 0

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify({
        distanceMeters,
        distanceKm: Number((distanceMeters / 1000).toFixed(2)),
        durationSeconds,
        durationMinutes: Math.max(1, Math.round(durationSeconds / 60)),
        provider: 'google_routes',
      }),
    }
  } catch (err: any) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err?.message || 'Route calculation failed' }),
    }
  }
}
