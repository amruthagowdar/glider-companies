import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock } from 'lucide-react'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function formatDisplayDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function toIsoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function computePopoverPosition(
  triggerEl: HTMLElement | null,
  width: number,
  estHeight: number
): React.CSSProperties {
  if (!triggerEl) return { position: 'fixed', top: 0, left: 0, zIndex: 9999 }
  const rect = triggerEl.getBoundingClientRect()
  const margin = 8
  let left = rect.left
  if (left + width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - width - margin)
  }
  let top = rect.bottom + 6
  if (top + estHeight > window.innerHeight - margin && rect.top - estHeight - 6 >= margin) {
    top = rect.top - estHeight - 6
  }
  return { position: 'fixed', top, left, zIndex: 9999 }
}

export interface CalendarPickerProps {
  value: string
  onChange: (value: string) => void
  min?: string
  disabled?: boolean
  placeholder?: string
  className?: string
}

export const CalendarPicker: React.FC<CalendarPickerProps> = ({
  value,
  onChange,
  min,
  disabled,
  placeholder = 'Select date',
  className = '',
}) => {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<React.CSSProperties>({})
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  const initialDate = useMemo(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m] = value.split('-').map(Number)
      return { year: y, month: m - 1 }
    }
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  }, [value])

  const [viewYear, setViewYear] = useState(initialDate.year)
  const [viewMonth, setViewMonth] = useState(initialDate.month)

  useEffect(() => {
    if (open) {
      setViewYear(initialDate.year)
      setViewMonth(initialDate.month)
      setPos(computePopoverPosition(btnRef.current, 288, 330))
    }
  }, [open, initialDate.year, initialDate.month])

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      const t = e.target as Node
      if (
        btnRef.current &&
        !btnRef.current.contains(t) &&
        popRef.current &&
        !popRef.current.contains(t)
      ) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onReposition = () => setPos(computePopoverPosition(btnRef.current, 288, 330))
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onReposition, true)
    window.addEventListener('resize', onReposition)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onReposition, true)
      window.removeEventListener('resize', onReposition)
    }
  }, [open])

  const todayIso = useMemo(() => {
    const d = new Date()
    return toIsoDate(d.getFullYear(), d.getMonth(), d.getDate())
  }, [])

  const days = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay()
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const cells: Array<{ day: number | null; iso: string | null }> = []
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, iso: null })
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, iso: toIsoDate(viewYear, viewMonth, d) })
    }
    return cells
  }, [viewYear, viewMonth])

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11)
      setViewYear((y) => y - 1)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0)
      setViewYear((y) => y + 1)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  return (
    <div className={`relative ${className}`}>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-left text-sm font-medium text-[#171717] hover:border-[#F4770B]/60 focus:outline-none focus:ring-2 focus:ring-[#F4770B]/20 focus:border-[#F4770B] disabled:bg-slate-100 disabled:text-slate-400 transition"
      >
        <span className={value ? 'text-[#171717] font-semibold truncate' : 'text-slate-400 truncate'}>
          {value ? formatDisplayDate(value) : placeholder}
        </span>
        <CalendarIcon size={15} className="text-[#F4770B] shrink-0" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            style={pos}
            className="w-72 rounded-2xl border border-[#E5DDD4] bg-white p-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3 bg-[#F3EEE9] rounded-xl px-2 py-1.5">
              <button
                type="button"
                onClick={prevMonth}
                className="p-1 rounded-lg hover:bg-white text-[#171717]"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-sm font-bold text-[#171717]">
                {MONTHS[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                className="p-1 rounded-lg hover:bg-white text-[#171717]"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-1">
              {WEEKDAYS.map((w) => (
                <div
                  key={w}
                  className="text-center text-[11px] font-bold text-slate-400 py-1"
                >
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {days.map((cell, idx) => {
                if (!cell.day || !cell.iso) return <div key={`empty-${idx}`} />
                const isSelected = value === cell.iso
                const isToday = todayIso === cell.iso
                const isDisabled = Boolean(min && cell.iso < min)
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      onChange(cell.iso!)
                      setOpen(false)
                    }}
                    className={`h-8 rounded-lg text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-[#F4770B] text-white shadow-xs'
                        : isToday
                          ? 'bg-[#F3EEE9] text-[#171717] border border-[#F4770B]/40 hover:bg-[#F4770B]/15'
                          : 'text-[#171717] hover:bg-[#F3EEE9]'
                    } disabled:opacity-30 disabled:cursor-not-allowed`}
                  >
                    {cell.day}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-[#F3EEE9] text-xs">
              <button
                type="button"
                onClick={() => {
                  onChange('')
                  setOpen(false)
                }}
                className="font-semibold text-slate-500 hover:text-[#171717] px-2 py-1 rounded-md hover:bg-[#F3EEE9]"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={Boolean(min && todayIso < min)}
                onClick={() => {
                  onChange(todayIso)
                  setOpen(false)
                }}
                className="font-bold text-[#F4770B] hover:text-[#d96606] px-2 py-1 rounded-md hover:bg-[#F4770B]/10 disabled:opacity-40"
              >
                Today
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}

export interface TimePickerProps {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  placeholder?: string
  className?: string
}

function formatDisplayTime(hhmm: string): string {
  if (!hhmm || !/^\d{1,2}:\d{2}/.test(hhmm)) return ''
  const [hRaw, m] = hhmm.split(':').map(Number)
  const period = hRaw >= 12 ? 'PM' : 'AM'
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`
}

export const TimePicker: React.FC<TimePickerProps> = ({
  value,
  onChange,
  disabled,
  placeholder = 'Select time',
  className = '',
}) => {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<React.CSSProperties>({})
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  const parsed = useMemo(() => {
    if (value && /^\d{1,2}:\d{2}/.test(value)) {
      const [hRaw, m] = value.split(':').map(Number)
      return {
        hour12: hRaw % 12 === 0 ? 12 : hRaw % 12,
        minute: m,
        period: (hRaw >= 12 ? 'PM' : 'AM') as 'AM' | 'PM',
      }
    }
    return { hour12: 10, minute: 0, period: 'AM' as 'AM' | 'PM' }
  }, [value])

  useEffect(() => {
    if (open) {
      setPos(computePopoverPosition(btnRef.current, 256, 290))
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      const t = e.target as Node
      if (
        btnRef.current &&
        !btnRef.current.contains(t) &&
        popRef.current &&
        !popRef.current.contains(t)
      ) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onReposition = () => setPos(computePopoverPosition(btnRef.current, 256, 290))
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onReposition, true)
    window.addEventListener('resize', onReposition)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onReposition, true)
      window.removeEventListener('resize', onReposition)
    }
  }, [open])

  const commitTime = (h12: number, min: number, period: 'AM' | 'PM') => {
    let h24 = h12 % 12
    if (period === 'PM') h24 += 12
    onChange(`${String(h24).padStart(2, '0')}:${String(min).padStart(2, '0')}`)
  }

  const hours = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  const minutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]

  return (
    <div className={`relative ${className}`}>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-left text-sm font-medium text-[#171717] hover:border-[#F4770B]/60 focus:outline-none focus:ring-2 focus:ring-[#F4770B]/20 focus:border-[#F4770B] disabled:bg-slate-100 disabled:text-slate-400 transition"
      >
        <span className={value ? 'text-[#171717] font-semibold truncate' : 'text-slate-400 truncate'}>
          {value ? formatDisplayTime(value) : placeholder}
        </span>
        <Clock size={15} className="text-[#F4770B] shrink-0" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            style={pos}
            className="w-64 rounded-2xl border border-[#E5DDD4] bg-white p-3.5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between bg-[#F3EEE9] rounded-xl px-2.5 py-1.5">
              <span className="text-xs font-bold text-[#171717] uppercase">Pick Time</span>
              <div className="inline-flex rounded-lg border border-[#E5DDD4] p-0.5 bg-white">
                {(['AM', 'PM'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => commitTime(parsed.hour12, parsed.minute, p)}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition ${
                      parsed.period === p
                        ? 'bg-[#171717] text-white'
                        : 'text-slate-600 hover:text-[#171717]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Hour
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {hours.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => commitTime(h, parsed.minute, parsed.period)}
                      className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                        parsed.hour12 === h
                          ? 'bg-[#F4770B] text-white'
                          : 'bg-[#F3EEE9]/70 text-[#171717] hover:bg-[#F3EEE9]'
                      }`}
                    >
                      {String(h).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Min
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {minutes.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => commitTime(parsed.hour12, m, parsed.period)}
                      className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                        parsed.minute === m
                          ? 'bg-[#F4770B] text-white'
                          : 'bg-[#F3EEE9]/70 text-[#171717] hover:bg-[#F3EEE9]'
                      }`}
                    >
                      {String(m).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#F3EEE9] text-xs">
              <button
                type="button"
                onClick={() => {
                  const now = new Date()
                  onChange(
                    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
                  )
                  setOpen(false)
                }}
                className="font-bold text-[#F4770B] hover:text-[#d96606] px-2 py-1 rounded-md hover:bg-[#F4770B]/10"
              >
                Now
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="font-bold bg-[#171717] text-white px-3 py-1 rounded-lg hover:bg-black"
              >
                Done
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
