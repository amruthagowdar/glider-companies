import React from 'react'

interface TollParkingReceiptsProps {
  notes?: string | null
}

export const TollParkingReceipts: React.FC<TollParkingReceiptsProps> = ({ notes }) => {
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
    <div className="card p-4 space-y-2.5 text-xs">
      <div className="font-semibold text-slate-700">
        <span>Toll &amp; Parking Receipts</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {tollImgs.map((img, i) => (
          <a
            key={`toll-${i}`}
            href={img}
            target="_blank"
            rel="noreferrer"
            className="block space-y-1"
          >
            <span className="text-[11px] font-medium text-slate-600">
              Toll Receipt{tollImgs.length > 1 ? ` #${i + 1}` : ''}
            </span>
            <img
              src={img}
              alt={`Toll Receipt ${i + 1}`}
              className="w-full h-32 object-cover rounded-lg border border-slate-200 hover:opacity-90 transition"
            />
          </a>
        ))}
        {parkingImgs.map((img, i) => (
          <a
            key={`parking-${i}`}
            href={img}
            target="_blank"
            rel="noreferrer"
            className="block space-y-1"
          >
            <span className="text-[11px] font-medium text-slate-600">
              Parking Receipt{parkingImgs.length > 1 ? ` #${i + 1}` : ''}
            </span>
            <img
              src={img}
              alt={`Parking Receipt ${i + 1}`}
              className="w-full h-32 object-cover rounded-lg border border-slate-200 hover:opacity-90 transition"
            />
          </a>
        ))}
      </div>
    </div>
  )
}
