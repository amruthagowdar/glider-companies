import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, parseISO } from 'date-fns'
import type { Trip, TripStatus, ServiceType } from '../types'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatDate(dateStr: string): string {
  try {
    return format(parseISO(dateStr), 'dd MMM yyyy')
  } catch {
    return dateStr
  }
}

export function formatDateTime(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return ''
  try {
    const d = dateStr instanceof Date ? dateStr : parseISO(String(dateStr))
    return format(d, 'dd MMM yyyy, hh:mm a')
  } catch {
    return String(dateStr)
  }
}

export function formatTime(timeStr: string): string {
  try {
    const [hours, minutes] = timeStr.split(':')
    const h = parseInt(hours)
    const ampm = h >= 12 ? 'PM' : 'AM'
    const displayHour = h % 12 || 12
    return `${displayHour}:${minutes} ${ampm}`
  } catch {
    return timeStr
  }
}

export const tripStatusConfig: Record<TripStatus, { label: string; color: string }> = {
  PENDING: { label: 'Pending', color: 'bg-slate-100 text-slate-700' },
  CONFIRMED: { label: 'Confirmed', color: 'bg-blue-100 text-blue-700' },
  TRIP_CREATED: { label: 'Trip Created', color: 'bg-sky-50 text-sky-700 border border-sky-200' },
  SEARCHING_DRIVER: { label: 'Searching for Driver', color: 'bg-amber-100 text-amber-800 border border-amber-200' },
  ACCEPTED: { label: 'Driver Accepted', color: 'bg-indigo-100 text-indigo-700' },
  DRIVER_ASSIGNED: { label: 'Driver Assigned', color: 'bg-indigo-100 text-indigo-700' },
  EN_ROUTE: { label: 'En Route', color: 'bg-cyan-100 text-cyan-700' },
  ARRIVED: { label: 'Arrived', color: 'bg-purple-100 text-purple-700' },
  TRIP_STARTED: { label: 'Trip Started', color: 'bg-amber-100 text-amber-700' },
  IN_PROGRESS: { label: 'In Progress', color: 'bg-amber-100 text-amber-700' },
  TRIP_COMPLETED: { label: 'Trip Completed', color: 'bg-emerald-100 text-emerald-700' },
  COMPLETED: { label: 'Completed', color: 'bg-emerald-100 text-emerald-700' },
  CANCELLED: { label: 'Cancelled', color: 'bg-red-100 text-red-700' },
}

export function canDeleteTrip(trip: Pick<Trip, 'tripStatus' | 'driverId'>): boolean {
  const status = (trip.tripStatus || '').toUpperCase()
  if (trip.driverId) return false
  return ['PENDING', 'CONFIRMED', 'TRIP_CREATED', 'SEARCHING_DRIVER'].includes(status)
}

export function canCompanyCancelTrip(
  trip: Pick<Trip, 'tripStatus' | 'scheduledDate' | 'scheduledTime'>
): boolean {
  const st = String(trip.tripStatus || '').toUpperCase()
  if (
    [
      'COMPLETED',
      'TRIP_COMPLETED',
      'CANCELLED',
      'CANCELLED_BY_DRIVER',
      'CANCELLED_BY_CUSTOMER',
      'REJECTED',
    ].includes(st)
  ) {
    return false
  }
  if (!trip.scheduledDate || !trip.scheduledTime) return false
  const datePart = String(trip.scheduledDate).trim().slice(0, 10)
  const timeMatch = String(trip.scheduledTime).trim().match(/^(\d{1,2}):(\d{2})/)
  if (!timeMatch) return false
  const hh = timeMatch[1].padStart(2, '0')
  const mm = timeMatch[2]
  const pickupMs = new Date(`${datePart}T${hh}:${mm}:00+05:30`).getTime()
  if (Number.isNaN(pickupMs)) return false
  return pickupMs - Date.now() >= 2 * 60 * 60 * 1000
}

export const serviceTypeConfig: Record<ServiceType, { label: string; color: string; icon: string; bg: string }> = {
  RAC: { label: 'Airport Transfer', color: 'text-sky-700', bg: 'bg-sky-50 border-sky-200', icon: 'Plane' },
  ETS: { label: 'Employee Transport', color: 'text-indigo-700', bg: 'bg-indigo-50 border-indigo-200', icon: 'Users' },
  OUTSTATION: { label: 'Outstation', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', icon: 'MapPin' },
  PACKAGE: { label: 'Package', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', icon: 'Package' },
}

export function getWalletColor(balance: number, threshold: number = 1000): 'green' | 'amber' | 'red' {
  if (balance >= threshold * 2) return 'green'
  if (balance >= threshold) return 'amber'
  return 'red'
}

export function truncate(str: string, length: number = 30): string {
  return str.length > length ? str.substring(0, length) + '...' : str
}

export function generateTripNo(): string {
  return `TRP-${Math.random().toString(36).substring(2, 7).toUpperCase()}`
}
