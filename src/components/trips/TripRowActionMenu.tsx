import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MoreVertical, Pencil, XCircle } from 'lucide-react'

interface TripRowActionMenuProps {
  canEdit?: boolean
  onEdit?: () => void
  canCancel: boolean
  onCancel: () => void
}

export const TripRowActionMenu: React.FC<TripRowActionMenuProps> = ({
  canEdit,
  onEdit,
  canCancel,
  onCancel,
}) => {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<React.CSSProperties>({})
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const updatePos = () => {
      if (!btnRef.current) return
      const rect = btnRef.current.getBoundingClientRect()
      const menuW = 160
      const left = Math.max(8, Math.min(rect.right - menuW, window.innerWidth - menuW - 8))
      const top = rect.bottom + 6
      setPos({ position: 'fixed', top, left, width: menuW, zIndex: 9999 })
    }
    updatePos()
    const onDocClick = (e: MouseEvent) => {
      const t = e.target as Node
      if (
        btnRef.current &&
        !btnRef.current.contains(t) &&
        menuRef.current &&
        !menuRef.current.contains(t)
      ) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', updatePos, true)
    window.addEventListener('resize', updatePos)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', updatePos, true)
      window.removeEventListener('resize', updatePos)
    }
  }, [open])

  if (!canCancel && !(canEdit && onEdit)) {
    return <span className="text-xs text-slate-400">—</span>
  }

  return (
    <div className="inline-flex justify-end">
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOpen((o) => !o)
        }}
        className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-[#171717] transition"
        title="Trip Actions"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={pos}
            onClick={(e) => e.stopPropagation()}
            className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl space-y-0.5"
          >
            {canEdit && onEdit && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onEdit()
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold text-sky-700 hover:bg-sky-50 transition"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Trip</span>
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onCancel()
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold text-rose-700 hover:bg-rose-50 transition"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancel Trip</span>
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  )
}
