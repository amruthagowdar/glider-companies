import React, { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Modal } from '../ui/Modal'
import { vendorApi } from '../../lib/api'
import { canCompanyCancelTrip } from '../../lib/utils'
import type { Trip } from '../../types'
import { XCircle } from 'lucide-react'

interface CancelTripModalProps {
  trip: Trip | null
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
}

const PRESET_REASONS = [
  'Schedule changed',
  'Guest cancelled travel',
  'Booked by mistake',
  'Alternate cab arranged',
]

export const CancelTripModal: React.FC<CancelTripModalProps> = ({
  trip,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const queryClient = useQueryClient()
  const [reason, setReason] = useState('')

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!trip) return
      if (!canCompanyCancelTrip(trip)) {
        throw new Error('Trips can only be cancelled at least 2 hours before pickup time')
      }
      const trimmed = reason.trim()
      if (!trimmed) {
        throw new Error('Please enter a cancellation reason')
      }
      const baseNotes = String(trip.notes || '').trim()
      const updatedNotes = `${baseNotes} [Company Cancel Reason: ${trimmed}]`.trim()
      await vendorApi.updateTrip(trip.id, {
        tripStatus: 'CANCELLED',
        notes: updatedNotes,
      })
    },
    onSuccess: () => {
      toast.success('Trip cancelled successfully')
      queryClient.invalidateQueries({ queryKey: ['trips'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      setReason('')
      onClose()
      onSuccess?.()
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to cancel trip')
    },
  })

  if (!trip) return null

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Cancel Trip — ${trip.tripNo}`} size="md">
      <div className="space-y-4">
        <div className="rounded-xl bg-[#F3EEE9] border border-[#E5DDD4] p-3 text-xs text-[#171717]">
          <p className="font-bold">{trip.passengerName} ({trip.serviceType})</p>
          <p className="text-slate-600 mt-0.5 truncate">
            {trip.pickup} → {trip.drop}
          </p>
        </div>

        <div>
          <label className="label text-xs font-bold text-[#171717]">Quick Reason</label>
          <div className="flex flex-wrap gap-1.5 mt-1">
            {PRESET_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                  reason === preset
                    ? 'bg-[#171717] text-white border-[#171717]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-[#F3EEE9]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label text-xs font-bold text-[#171717]">
            Cancellation Reason *
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Enter reason for cancelling this trip..."
            className="input text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Keep Trip
          </button>
          <button
            type="button"
            disabled={cancelMutation.isPending || !reason.trim()}
            onClick={() => cancelMutation.mutate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 transition"
          >
            <XCircle className="w-3.5 h-3.5" />
            {cancelMutation.isPending ? 'Cancelling...' : 'Confirm Cancel Trip'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
