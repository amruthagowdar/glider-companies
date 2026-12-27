import { neon } from '@neondatabase/serverless'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Neon-Connection-String',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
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
    const query = typeof body.query === 'string' ? body.query : ''
    const params = Array.isArray(body.params) ? body.params : []
    if (!query.trim()) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Missing SQL query' }),
      }
    }

    const connStr = process.env.DATABASE_URL
    if (!connStr) {
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'DATABASE_URL environment variable is not configured' }),
      }
    }
    const sql = neon(connStr)
    const rows = await sql.query(query, params)
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ rows }),
    }
  } catch (err: any) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: err?.message || 'Database query failed' }),
    }
  }
}
