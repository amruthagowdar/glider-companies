import React, { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  Navigation,
  Clock,
  Car,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react'
import { vendorApi } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import { StatCard, LoadingState } from '../components/ui/LoadingState'
import { StatusBadge } from '../components/ui/StatusBadge'
import { DataTable } from '../components/ui/DataTable'
import { CreateTripModal } from '../components/trips/CreateTripModal'
import { TripDetailDrawer } from '../components/trips/TripDetailDrawer'
import { TripRouteMapModal } from '../components/trips/TripRouteMapModal'
import { SlideDeleteAction } from '../components/ui/SlideDeleteAction'
import { SlideDeleteModal } from '../components/ui/SlideDeleteModal'
import { EditTripModal } from '../components/trips/EditTripModal'
import { formatCurrency, canDeleteTrip } from '../lib/utils'
import type { DashboardData, Trip, ServiceType } from '../types'
import toast from 'react-hot-toast'

export const DashboardPage: React.FC = () => {
  const { user } = useAuth()
  const companyId = user?.companyId || 'none'
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [createTripOpen, setCreateTripOpen] = useState(false)
  const [tripServiceType, setTripServiceType] = useState<ServiceType | undefined>(undefined)
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null)
  const [routeTrip, setRouteTrip] = useState<Trip | null>(null)

  // Edit & Slide Delete States
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null)
  const [deletingItem, setDeletingItem] = useState<{
    type: 'TRIP' | 'TRANSACTION'
    id: string
    title: string
    details?: string
  } | null>(null)

  const handlePushToDriver = async (trip: Trip) => {
    const now = new Date().toISOString()
    const existingNotes = trip.notes || ''
    const updatedNotes = existingNotes.includes('[PushedAt:')
      ? existingNotes.replace(/\[PushedAt:[^\]]+\]/, `[PushedAt: ${now}]`)
      : `${existingNotes} [PushedAt: ${now}]`.trim()

    localStorage.setItem(`glide_pushed_${trip.id}`, Date.now().toString())
    localStorage.setItem(`glide_pushed_${trip.tripNo}`, Date.now().toString())

    // Immediately open drawer and update UI state so user sees live timer & fare boost right away
    const updatedTrip: Trip = {
      ...trip,
      tripStatus: 'SEARCHING_DRIVER',
      notes: updatedNotes,
    }
    setSelectedTrip(updatedTrip)

    try {
      await vendorApi.updateTrip(trip.id, { tripStatus: 'SEARCHING_DRIVER', notes: updatedNotes })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['trips'] })
      toast.success(`Trip ${trip.tripNo} pushed to driver pool. Searching for nearby drivers...`, {
        icon: '📡',
        duration: 4000,
      })
    } catch (err) {
      console.error('Failed to push trip to driver:', err)
      toast.error('Could not push trip to drivers. Please try again.')
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingItem) return
    try {
      if (deletingItem.type === 'TRIP') {
        await vendorApi.deleteTrip(deletingItem.id)
        toast.success(`${deletingItem.title} deleted successfully`)
      } else {
        await vendorApi.deleteTransaction(deletingItem.id)
        toast.success(`Transaction deleted successfully`)
      }
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: ['trips'] })
      queryClient.invalidateQueries({ queryKey: ['wallet'] })
      queryClient.invalidateQueries({ queryKey: ['wallet-transactions'] })
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete record')
    } finally {
      setDeletingItem(null)
    }
  }

  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ['dashboard', companyId],
    enabled: Boolean(user?.companyId),
    refetchOnWindowFocus: true,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      try {
        const res = await vendorApi.getDashboard()
        const raw = res.data?.data || res.data || {}
        return {
          todayTrips: raw.todayTrips || {
            total: raw.totalTrips ?? 0,
            pending: 0,
            confirmed: raw.activeTrips ?? 0,
            inProgress: raw.activeTrips ?? 0,
            completed: Math.max(0, (raw.totalTrips ?? 0) - (raw.activeTrips ?? 0)),
            cancelled: 0,
          },
          walletBalance: parseFloat(raw.walletBalance ?? 0),
          lowBalanceThreshold: raw.lowBalanceThreshold ?? 1000,
          activeDrivers: raw.activeDrivers ?? raw.totalDrivers ?? 0,
          totalDrivers: raw.totalDrivers ?? 0,
          upcomingTrips: raw.upcomingTrips || [],
          recentTrips: raw.recentTrips || [],
          recentTransactions: raw.recentTransactions || [],
        }
      } catch {
        return {
          todayTrips: {
            total: 0,
            pending: 0,
            confirmed: 0,
            inProgress: 0,
            completed: 0,
            cancelled: 0,
          },
          walletBalance: 0,
          lowBalanceThreshold: 1000,
          activeDrivers: 0,
          totalDrivers: 0,
          upcomingTrips: [],
          recentTrips: [],
          recentTransactions: [],
        }
      }
    },
  })

  if (isLoading) {
    return <LoadingState message="Loading company dashboard..." />
  }

  const todayTrips = data?.todayTrips || {
    total: 0,
    pending: 0,
    confirmed: 0,
    inProgress: 0,
    completed: 0,
    cancelled: 0,
  }

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Company Travel Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Book Rent A Cab rides and track your company trips in real time
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setTripServiceType(undefined)
              setCreateTripOpen(true)
            }}
            className="btn-accent text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-sm"
          >
            <Car className="w-4 h-4" />
            <span>Rent A Cab</span>
          </button>
        </div>
      </div>

      {/* Stat Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Today's Trips"
          value={todayTrips.total}
          subtitle={`${todayTrips.inProgress} active · ${todayTrips.completed} completed`}
          icon={<Navigation className="w-5 h-5" />}
          colorClass="bg-[#F4770B]/15 text-[#F4770B]"
          onClick={() => navigate('/trips')}
        />
        <StatCard
          title="Completed Today"
          value={todayTrips.completed}
          subtitle="Trips completed today"
          icon={<CheckCircle2 className="w-5 h-5 text-[#171717]" />}
          colorClass="bg-[#F3EEE9] text-[#171717] border border-[#171717]/15"
          onClick={() => navigate('/trips')}
        />
        <StatCard
          title="Active Trips"
          value={todayTrips.inProgress}
          subtitle="Trips currently active & on road"
          icon={<Car className="w-5 h-5" />}
          colorClass="bg-[#171717] text-[#F4770B]"
          onClick={() => navigate('/trips')}
        />
        <StatCard
          title="Upcoming Trips"
          value={data?.upcomingTrips?.length ?? 0}
          subtitle="Trips scheduled for departure"
          icon={<Clock className="w-5 h-5" />}
          colorClass="bg-purple-100 text-purple-800"
          onClick={() => navigate('/trips')}
        />
      </div>

      {/* Recent Trips Section */}
      <div className="card overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-sky-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Recent Trips</h2>
            <p className="text-xs text-slate-500">Last 10 scheduled or executed trips</p>
          </div>
          <button
            onClick={() => navigate('/trips')}
            className="text-xs text-sky-700 hover:text-sky-900 font-semibold flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <DataTable<Trip>
          columns={[
            {
              key: 'tripNo',
              header: 'Trip No',
              render: (row) => <span className="font-semibold text-sky-900">{row.tripNo}</span>,
            },
            {
              key: 'serviceType',
              header: 'Service',
              render: (row) => {
                const isETS = row.serviceType === 'ETS' || String(row.tripNo || '').startsWith('ETS-')
                return (
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded ${
                      isETS
                        ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                        : 'bg-sky-50 text-sky-800 border border-sky-200'
                    }`}
                  >
                    {isETS ? 'ETS' : row.serviceType}
                  </span>
                )
              },
            },
            {
              key: 'passengerName',
              header: 'Passenger',
              render: (row) => (
                <p className="font-medium text-slate-800">{row.passengerName}</p>
              ),
            },
            {
              key: 'route',
              header: 'Route',
              render: (row) => (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setRouteTrip(row)
                  }}
                  title={`${row.pickup} → ${row.drop}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Navigation className="w-3 h-3 text-sky-700" />
                  <span>View Route</span>
                </button>
              ),
            },
            {
              key: 'vehicleRegNo',
              header: 'Vehicle',
              render: (row) => (
                <span className="text-xs font-medium text-slate-700">
                  {row.vehicleRegNo || (row.driverId ? 'Assigned Vehicle' : 'Unassigned')}
                </span>
              ),
            },
            {
              key: 'tripStatus',
              header: 'Status',
              render: (row) => <StatusBadge status={row.tripStatus} />,
            },
            {
              key: 'tripAmount',
              header: 'Fare',
              render: (row) => (
                <span className="font-semibold text-slate-800">
                  {formatCurrency(row.tripAmount || 0)}
                </span>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              className: 'text-right',
              render: (row) => {
                const canPush =
                  ['TRIP_CREATED', 'CONFIRMED', 'PENDING', 'SEARCHING_DRIVER'].includes(row.tripStatus) &&
                  (!row.driverName || row.driverName.toLowerCase().includes('unassigned') || row.driverName === '')
                const allowModify = canDeleteTrip(row)
                const openDeleteModal = () =>
                  setDeletingItem({
                    type: 'TRIP',
                    id: row.id,
                    title: `Trip ${row.tripNo}`,
                    details: `${row.passengerName} (${row.serviceType}) • ${row.pickup} → ${row.drop}`,
                  })
                return (
                  <SlideDeleteAction
                    itemLabel="trip"
                    onEdit={allowModify ? () => setEditingTrip(row) : undefined}
                    onPushToDriver={canPush ? () => handlePushToDriver(row) : undefined}
                    isSearchingDriver={row.tripStatus === 'SEARCHING_DRIVER'}
                    onDelete={allowModify ? openDeleteModal : undefined}
                    onSlideDelete={allowModify ? openDeleteModal : undefined}
                  />
                )
              },
            },
          ]}
          data={data?.recentTrips || []}
          keyExtractor={(t) => t.id}
          onRowClick={(t) => setSelectedTrip(t)}
          emptyMessage="No recent trips found"
          emptyDescription="Create your first fleet trip using the button above."
        />
      </div>

      {/* Modals & Drawers */}
      <CreateTripModal
        isOpen={createTripOpen}
        initialServiceType={tripServiceType}
        onClose={() => setCreateTripOpen(false)}
      />

      <TripDetailDrawer
        trip={selectedTrip}
        isOpen={!!selectedTrip}
        onClose={() => setSelectedTrip(null)}
        onDelete={(t) => {
          setSelectedTrip(null)
          setDeletingItem({
            type: 'TRIP',
            id: t.id,
            title: `Trip ${t.tripNo}`,
            details: `${t.passengerName} (${t.serviceType}) • ${t.pickup} → ${t.drop}`,
          })
        }}
      />

      {/* Edit Trip Modal */}
      <EditTripModal
        trip={editingTrip}
        isOpen={!!editingTrip}
        onClose={() => setEditingTrip(null)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['dashboard'] })
          queryClient.invalidateQueries({ queryKey: ['trips'] })
        }}
      />

      <TripRouteMapModal
        trip={routeTrip}
        onClose={() => setRouteTrip(null)}
      />

      {/* Slide to Delete Modal */}
      <SlideDeleteModal
        isOpen={!!deletingItem}
        onClose={() => setDeletingItem(null)}
        onConfirmDelete={handleConfirmDelete}
        title={`Delete ${deletingItem?.type === 'TRIP' ? 'Trip' : 'Transaction'}`}
        entityName={deletingItem?.title || ''}
        entityDetails={deletingItem?.details}
      />
    </div>
  )
}
