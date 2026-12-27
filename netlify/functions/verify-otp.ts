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
    const { phone, otp } = (await req.json()) as { phone?: string; otp?: string }
    const digits = String(phone || '').replace(/\D/g, '')
    const phone10 = digits.length > 10 ? digits.slice(-10) : digits
    const code = String(otp || '').trim()

    if (phone10.length !== 10 || code.length !== 6) {
      return new Response(JSON.stringify({ verified: false, error: 'Invalid phone or OTP' }), {
        status: 400,
        headers: corsHeaders,
      })
    }

    const dbUrl = process.env.DATABASE_URL
    if (!dbUrl) {
      return new Response(JSON.stringify({ verified: false, error: 'Server configuration missing' }), {
        status: 500,
        headers: corsHeaders,
      })
    }

    const sql = neon(dbUrl)
    const rows = await sql`
      SELECT otp FROM driver_otps
      WHERE phone = ${phone10} AND otp = ${code} AND expires_at > NOW()
      LIMIT 1
    `
    if (rows.length === 0) {
      return new Response(
        JSON.stringify({ verified: false, error: 'Incorrect or expired verification code.' }),
        { status: 401, headers: corsHeaders }
      )
    }

    await sql`DELETE FROM driver_otps WHERE phone = ${phone10}`
    return new Response(JSON.stringify({ verified: true }), {
      status: 200,
      headers: corsHeaders,
    })
  } catch (err: any) {
    return new Response(JSON.stringify({ verified: false, error: err?.message || 'Internal error' }), {
      status: 500,
      headers: corsHeaders,
    })
  }
}
