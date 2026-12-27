import React from 'react'
import { useNavigate } from 'react-router-dom'
import { Car } from 'lucide-react'
import { CreateTripModal } from '../components/trips/CreateTripModal'

export const RentACabPage: React.FC = () => {
  const navigate = useNavigate()

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
          <Car className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Rent A Cab</h1>
          <p className="text-xs text-slate-500">Create Airport Transfer, Package, or Outstation bookings</p>
        </div>
      </div>

      <CreateTripModal
        isOpen={true}
        onClose={() => navigate('/')}
      />
    </div>
  )
}
