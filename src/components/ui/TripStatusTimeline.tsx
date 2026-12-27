import React from 'react'
import { cn, formatDateTime } from '../../lib/utils'
import type { TripStatusHistory, TripStatus, Trip } from '../../types'
import { CheckCircle, Circle, Radio, Users } from 'lucide-react'

interface TripStatusTimelineProps {
  trip?: Trip | null
  history?: TripStatusHistory[]
  currentStatus: TripStatus
}

export const TripStatusTimeline: React.FC<TripStatusTimelineProps> = ({
  trip,
  currentStatus,
}) => {
  const statusUpper = String(currentStatus || '').toUpperCase()
  const isCancelled = statusUpper === 'CANCELLED'
  const isCompleted = statusUpper === 'TRIP_COMPLETED' || statusUpper === 'COMPLETED'
  const isETS = trip ? trip.serviceType === 'ETS' || String(trip.tripNo || '').startsWith('ETS-') : false

  const isSearchingUnassigned =
    !trip?.driverId &&
    ['TRIP_CREATED', 'PENDING', 'CONFIRMED', 'SEARCHING_DRIVER'].includes(statusUpper)
  const isNotYetPushed =
    !trip?.driverId && ['TRIP_CREATED', 'PENDING', 'CONFIRMED'].includes(statusUpper)
  const tl = trip?.statusTimeline || {}
  const pushedMatch = trip?.notes?.match(/\[PushedAt:\s*([^\]]+)\]/)
  const pushedIso = tl.PUSHING_TO_DRIVER || (pushedMatch ? pushedMatch[1] : undefined)
  const boardingStops = tl.boardingStops || []
  const boardedCount = boardingStops.filter((b) => b.status === 'Boarded').length
  const totalStops = boardingStops.length

  const stages = [
    {
      id: 'TRIP_CREATED',
      title: 'Trip Created',
      desc: 'Booking created by vendor',
      timestamp: tl.TRIP_CREATED || trip?.createdAt,
    },
    {
      id: 'PUSHING_TO_DRIVER',
      title: 'Pushing to Driver',
      desc: 'Broadcasted to nearby drivers',
      timestamp: isNotYetPushed ? undefined : pushedIso,
    },
    {
      id: 'DRIVER_ACCEPTED',
      title: 'Driver Accepted',
      desc:
        trip?.driverName && !trip.driverName.toLowerCase().includes('unassigned')
          ? `Accepted by ${trip.driverName}`
          : 'Driver accepted the trip',
      timestamp: isSearchingUnassigned ? undefined : (tl.DRIVER_ACCEPTED || trip?.acceptedAt),
    },
    {
      id: 'REACHED_PICKUP',
      title: 'Reached to Pickup Point',
      desc: 'Driver entered pickup zone',
      timestamp: isSearchingUnassigned ? undefined : (tl.REACHED_PICKUP || trip?.reachedPickupAt),
    },
    {
      id: 'ARRIVED',
      title: 'Arrived',
      desc: 'Driver marked arrived at pickup',
      timestamp: isSearchingUnassigned ? undefined : (tl.ARRIVED || trip?.arrivedAt),
    },
    {
      id: 'BOARDED',
      title: 'Boarded',
      desc: isETS
        ? totalStops > 0
          ? `${boardedCount}/${totalStops} employees boarded`
          : 'Waiting for employee boarding'
        : 'Customer boarded the vehicle',
      timestamp: isSearchingUnassigned ? undefined : (tl.BOARDED || trip?.boardedAt),
    },
    {
      id: 'REACHED_DROP',
      title: 'Reached Drop Location',
      desc: 'Driver reached destination zone',
      timestamp: isSearchingUnassigned ? undefined : (tl.REACHED_DROP || trip?.reachedDropAt),
    },
    {
      id: 'TRIP_COMPLETED',
      title: 'End Trip',
      desc: isETS ? 'Employees dropped & trip ended' : 'Customer dropped & trip ended',
      timestamp: tl.TRIP_COMPLETED || trip?.completedAt || (isCompleted ? trip?.updatedAt : undefined),
    },
  ]

  let activeIndex = 0
  if (isCompleted) {
    activeIndex = 7
  } else {
    if (stages[1].timestamp || statusUpper === 'SEARCHING_DRIVER') activeIndex = 1
    if (
      stages[2].timestamp ||
      ['ACCEPTED', 'DRIVER_ASSIGNED', 'EN_ROUTE'].includes(statusUpper) ||
      (statusUpper === 'CONFIRMED' && Boolean(trip?.driverId))
    ) {
      activeIndex = 2
    }
    if (stages[3].timestamp) activeIndex = 3
    if (stages[4].timestamp || statusUpper === 'ARRIVED') activeIndex = 4
    if (stages[5].timestamp || ['TRIP_STARTED', 'IN_PROGRESS'].includes(statusUpper)) {
      activeIndex = 5
    }
    if (stages[6].timestamp) activeIndex = 6
    if (stages[7].timestamp) activeIndex = 7
  }

  return (
    <div className="space-y-1">
      {stages.map((stage, idx) => {
        const hasTime = Boolean(stage.timestamp)
        const isDone =
          !isCancelled &&
          (isCompleted ? true : idx < activeIndex || (idx === activeIndex && hasTime && idx !== 1))
        const isCurrent = !isCancelled && !isCompleted && idx === activeIndex && !isDone

        return (
          <div key={stage.id} className="flex items-start gap-3">
            <div className="flex flex-col items-center">
              <div
                className={cn(
                  'w-7 h-7 rounded-full border-2 flex items-center justify-center flex-shrink-0 z-10 transition-colors',
                  isDone
                    ? 'bg-emerald-500 border-emerald-500'
                    : isCurrent
                    ? 'bg-amber-500 border-amber-500 shadow-sm'
                    : 'bg-white border-slate-200'
                )}
              >
                {isDone ? (
                  <CheckCircle className="w-4 h-4 text-white" />
                ) : isCurrent ? (
                  <Radio className="w-4 h-4 text-white animate-pulse" />
                ) : (
                  <Circle className="w-2.5 h-2.5 text-slate-300" />
                )}
              </div>
              {idx < stages.length - 1 && (
                <div
                  className={cn(
                    'w-0.5 h-7 mt-1 transition-colors',
                    isDone ? 'bg-emerald-400' : 'bg-slate-200'
                  )}
                />
              )}
            </div>

            <div className="pb-3 flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p
                  className={cn(
                    'text-xs sm:text-sm font-bold',
                    isDone
                      ? 'text-slate-900'
                      : isCurrent
                      ? 'text-amber-900'
                      : 'text-slate-500'
                  )}
                >
                  {stage.title}
                </p>
                {isCurrent && (
                  <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full animate-pulse">
                    Current Stage
                  </span>
                )}
                {isDone && (
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    Completed
                  </span>
                )}
              </div>

              {stage.timestamp ? (
                <p
                  className={cn(
                    'text-[11px] font-medium mt-0.5',
                    isDone
                      ? 'text-emerald-700 font-semibold'
                      : isCurrent
                      ? 'text-amber-800 font-semibold'
                      : 'text-slate-500'
                  )}
                >
                  {formatDateTime(stage.timestamp)}
                </p>
              ) : (
                <p className="text-[11px] text-slate-400 mt-0.5">Pending</p>
              )}

              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                {stage.desc}
              </p>

              {stage.id === 'BOARDED' && boardingStops.length > 0 && (
                <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                    <Users className="w-3 h-3 text-sky-700" />
                    <span>{isETS ? 'Employee Boarding Live Status' : 'Passenger Boarding Status'}</span>
                  </div>
                  <div className="space-y-1">
                    {boardingStops.map((stop) => (
                      <div
                        key={stop.index}
                        className="flex items-center justify-between text-[11px] bg-white px-2.5 py-1 rounded-lg border border-slate-100"
                      >
                        <span className="font-semibold text-slate-800 truncate">
                          #{stop.index} {stop.name}
                        </span>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {stop.boardedAt && (
                            <span className="text-[10px] text-slate-400">
                              {formatDateTime(stop.boardedAt)}
                            </span>
                          )}
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded text-[10px] font-bold',
                              stop.status === 'Boarded'
                                ? 'bg-emerald-100 text-emerald-800'
                                : stop.status === 'No-Show'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                            )}
                          >
                            {stop.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      })}

      {isCancelled && (
        <div className="flex items-start gap-3 pt-1">
          <div className="w-7 h-7 rounded-full bg-red-500 border-2 border-red-500 flex items-center justify-center flex-shrink-0">
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <div className="pb-2">
            <p className="text-sm font-bold text-red-700">Trip Cancelled</p>
            <p className="text-xs text-red-500 mt-0.5">This trip was cancelled and closed.</p>
          </div>
        </div>
      )}
    </div>
  )
}
