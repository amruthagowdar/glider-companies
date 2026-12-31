import React, { useEffect, useState } from 'react'
import { X } from 'lucide-react'

interface TollParkingReceiptsProps {
  notes?: string | null
}

export const TollParkingReceipts: React.FC<TollParkingReceiptsProps> = ({ notes }) => {
  const [preview, setPreview] = useState<{ label: string; src: string } | null>(null)

  useEffect(() => {
    if (!preview) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreview(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [preview])

  const raw = String(notes || '')
  const tollImgs = Array.from(
    raw.matchAll(/\[Toll Receipt:\s*(data:image\/[^;\]]+;base64,[^\]]+)\]/gi)
  ).map((m) => m[1])
  const parkingImgs = Array.from(
    raw.matchAll(/\[Parking Receipt:\s*(data:image\/[^;\]]+;base64,[^\]]+)\]/gi)
  ).map((m) => m[1])

  if (tollImgs.length === 0 && parkingImgs.length === 0) {
    return null
  }

  return (
    <>
      <div className="card p-4 space-y-2.5 text-xs">
        <div className="font-semibold text-slate-700">
          <span>Toll &amp; Parking Receipts</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {tollImgs.map((img, i) => {
            const label = `Toll Receipt${tollImgs.length > 1 ? ` #${i + 1}` : ''}`
            return (
              <button
                key={`toll-${i}`}
                type="button"
                onClick={() => setPreview({ label, src: img })}
                className="block text-left space-y-1 cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-600">{label}</span>
                <img
                  src={img}
                  alt={label}
                  className="w-full h-32 object-cover rounded-lg border border-slate-200 hover:opacity-90 transition"
                />
              </button>
            )
          })}
          {parkingImgs.map((img, i) => {
            const label = `Parking Receipt${parkingImgs.length > 1 ? ` #${i + 1}` : ''}`
            return (
              <button
                key={`parking-${i}`}
                type="button"
                onClick={() => setPreview({ label, src: img })}
                className="block text-left space-y-1 cursor-pointer"
              >
                <span className="text-[11px] font-medium text-slate-600">{label}</span>
                <img
                  src={img}
                  alt={label}
                  className="w-full h-32 object-cover rounded-lg border border-slate-200 hover:opacity-90 transition"
                />
              </button>
            )
          })}
        </div>
      </div>

      {preview && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreview(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">{preview.label}</span>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 bg-slate-950/5 flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={preview.src}
                alt={preview.label}
                className="max-h-[72vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
