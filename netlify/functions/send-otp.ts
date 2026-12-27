import type { Context } from '@netlify/functions'
import { neon } from '@neondatabase/serverless'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

export default async (req: Request, _context: Context) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: corsHeaders,
    })
  }

  try {
    const { phone } = (await req.json()) as { phone?: string }
    const digits = String(phone || '').replace(/\D/g, '')
    const phone10 = digits.length > 10 ? digits.slice(-10) : digits
    if (phone10.length !== 10) {
      return new Response(JSON.stringify({ error: 'Invalid 10-digit phone number' }), {
        status: 400,
        headers: corsHeaders,
      })
    }

    const dbUrl = process.env.DATABASE_URL
    const fast2smsKey = process.env.FAST2SMS_API_KEY
    if (!dbUrl || !fast2smsKey) {
      return new Response(JSON.stringify({ error: 'Server configuration missing' }), {
        status: 500,
        headers: corsHeaders,
      })
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000))
    const sql = neon(dbUrl)
    await sql`
      CREATE TABLE IF NOT EXISTS driver_otps (
        phone TEXT PRIMARY KEY,
        otp TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      )
    `
    await sql`
      INSERT INTO driver_otps (phone, otp, expires_at)
      VALUES (${phone10}, ${otp}, NOW() + INTERVAL '5 minutes')
      ON CONFLICT (phone) DO UPDATE SET otp = ${otp}, expires_at = NOW() + INTERVAL '5 minutes'
    `

    const smsRes = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: fast2smsKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'otp',
        variables_values: otp,
        numbers: phone10,
      }),
    })

    const smsData = await smsRes.json().catch(() => ({}))
    if (!smsRes.ok || smsData?.return === false) {
      return new Response(
        JSON.stringify({ error: smsData?.message || 'Failed to send OTP via Fast2SMS' }),
        { status: 502, headers: corsHeaders }
      )
    }

    return new Response(JSON.stringify({ sent: true }), {
      status: 200,
      headers: corsHeaders,
    })
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'Internal error' }), {
      status: 500,
      headers: corsHeaders,
    })
  }
}
