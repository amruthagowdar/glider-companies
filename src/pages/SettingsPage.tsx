import React, { useState, useEffect } from 'react'
import { MapPin, Building2, CheckCircle2, Settings as SettingsIcon, Pencil, Car } from 'lucide-react'
import toast from 'react-hot-toast'
import { LocationMapModal } from '../components/trips/LocationMapModal'
import {
  COMPANY_LOCATION_STORAGE_KEY,
  getSavedCompanyLocation,
} from '../lib/routing'
import {
  COMPANY_RATE_CATEGORIES,
  fetchCompanyRatesForActiveCompanyFromNeon,
  fetchVendorCompanyLocationFromNeon,
  saveVendorCompanyLocationInNeon,
  type CompanyRatesBundle,
} from '../lib/neonClient'
import { useAuth } from '../contexts/AuthContext'

export const SettingsPage: React.FC = () => {
  const { user } = useAuth()
  const [companyName, setCompanyName] = useState(
    () => (user as any)?.companyName || user?.name || ''
  )
  const [address, setAddress] = useState('')
  const [lat, setLat] = useState<number | null>(null)
  const [lng, setLng] = useState<number | null>(null)
  const [hasSaved, setHasSaved] = useState<boolean>(() => Boolean(getSavedCompanyLocation()?.address))
  const [isEditing, setIsEditing] = useState<boolean>(() => !getSavedCompanyLocation()?.address)
  const [isMapOpen, setIsMapOpen] = useState(false)
  const [companyRates, setCompanyRates] = useState<CompanyRatesBundle | null>(null)

  useEffect(() => {
    const cid = (user as any)?.companyId
    let cancelled = false
    const loadRates = async () => {
      const bundle = await fetchCompanyRatesForActiveCompanyFromNeon(cid)
      if (!cancelled) setCompanyRates(bundle)
    }
    void loadRates()
    const timer = window.setInterval(() => {
      void loadRates()
    }, 15_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [user])

  useEffect(() => {
    const applySaved = (saved: ReturnType<typeof getSavedCompanyLocation>) => {
      if (!saved) return
      if (saved.companyName) setCompanyName(saved.companyName)
      if (saved.address) {
        setAddress(saved.address)
        setHasSaved(true)
        setIsEditing(false)
      }
      if (typeof saved.lat === 'number') setLat(saved.lat)
      if (typeof saved.lng === 'number') setLng(saved.lng)
    }

    applySaved(getSavedCompanyLocation())
    fetchVendorCompanyLocationFromNeon().then((remote) => {
      if (remote) applySaved(remote)
    })
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyName.trim()) {
      toast.error('Please enter a company / hub name.')
      return
    }
    if (!address.trim()) {
      toast.error('Please select or enter a company location.')
      return
    }
    const ts = Date.now()
    const payload = {
      companyName: companyName.trim(),
      address: address.trim(),
      lat,
      lng,
      updatedAt: ts,
    }
    localStorage.setItem(COMPANY_LOCATION_STORAGE_KEY, JSON.stringify(payload))
    setHasSaved(true)
    setIsEditing(false)
    window.dispatchEvent(new Event('company_location_updated'))
    await saveVendorCompanyLocationInNeon(payload)
    toast.success('Company location saved!')
  }

  return (
    <div className="space-y-6 w-full">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
          <SettingsIcon className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Settings</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure your company &amp; default hub location
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="card p-5 space-y-4 max-w-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Building2 className="w-4 h-4 text-blue-600" />
            <span>Company Location</span>
          </div>
          {!isEditing && hasSaved && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold">
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              Saved
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700">Company / Hub Name</label>
          <input
            type="text"
            value={companyName}
            disabled={!isEditing}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="e.g. Atharva Tech Hub"
            className="input text-sm disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700">Company Address</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={address}
              disabled={!isEditing}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Select company location on map..."
              className="input text-sm flex-1 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
            />
            <button
              type="button"
              disabled={!isEditing}
              onClick={() => setIsMapOpen(true)}
              className="btn-secondary text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <MapPin className="w-4 h-4 text-blue-600" />
              <span>Pick on Map</span>
            </button>
          </div>
          {lat !== null && lng !== null && (
            <p className="text-[11px] text-emerald-700 flex items-center gap-1 pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                Coordinates saved: {lat.toFixed(5)}, {lng.toFixed(5)}
              </span>
            </p>
          )}
        </div>

        <div className="pt-2 flex items-center gap-2">
          {isEditing ? (
            <>
              <button
                type="submit"
                className="btn-accent text-xs sm:text-sm font-semibold"
              >
                Save Company Location
              </button>
              {hasSaved && (
                <button
                  type="button"
                  onClick={() => {
                    const saved = getSavedCompanyLocation()
                    if (saved) {
                      if (saved.companyName) setCompanyName(saved.companyName)
                      if (saved.address) setAddress(saved.address)
                      setLat(typeof saved.lat === 'number' ? saved.lat : null)
                      setLng(typeof saved.lng === 'number' ? saved.lng : null)
                    }
                    setIsEditing(false)
                  }}
                  className="btn-secondary text-xs sm:text-sm font-semibold"
                >
                  Cancel
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-500 text-xs sm:text-sm font-semibold cursor-not-allowed"
              >
                Saved
              </button>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="btn-secondary text-xs sm:text-sm font-semibold flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Change</span>
              </button>
            </>
          )}
        </div>
      </form>

      <LocationMapModal
        isOpen={isMapOpen}
        onClose={() => setIsMapOpen(false)}
        title="Select Company Location"
        initialAddress={address}
        onSelectLocation={(addr, selectedLat, selectedLng) => {
          setAddress(addr)
          setLat(selectedLat ?? null)
          setLng(selectedLng ?? null)
        }}
      />

      {/* Company Fare (RAC, Package & Outstation) — synced dynamically from Admin */}
      {companyRates && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4 w-full">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <Car className="w-5 h-5 text-sky-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Company Fare (RAC, Package &amp; Outstation)
                </h2>
                <p className="text-xs text-slate-500">
                  Managed dynamically by Glider Admin for your company.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                companyRates.isCustomSaved
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              {companyRates.isCustomSaved ? 'Custom Company Fare' : 'Standard Portal Fare'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100 whitespace-nowrap">
                  <th className="py-2 pr-3 font-semibold">Vehicle Category</th>
                  <th className="py-2 px-2 font-semibold">RAC Base (₹)</th>
                  <th className="py-2 px-2 font-semibold">Pkg 4hr (₹)</th>
                  <th className="py-2 px-2 font-semibold">Pkg 8hr (₹)</th>
                  <th className="py-2 px-2 font-semibold">Pkg Extra Hr (₹)</th>
                  <th className="py-2 px-2 font-semibold">Pkg Extra Km (₹)</th>
                  <th className="py-2 px-2 font-semibold">Out Per Day (₹)</th>
                  <th className="py-2 px-2 font-semibold">Out Extra Km (₹)</th>
                  <th className="py-2 pl-2 font-semibold">Out Bata (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {COMPANY_RATE_CATEGORIES.map((cat) => (
                  <tr key={cat}>
                    <td className="py-3 pr-3 font-semibold text-slate-800 whitespace-nowrap">{cat}</td>
                    {[
                      companyRates.airportBaseFares[cat],
                      companyRates.packageRates[cat]['4 hrs'],
                      companyRates.packageRates[cat]['8 hrs'],
                      companyRates.packageRates[cat].extraHr,
                      companyRates.packageRates[cat].extraKm,
                      companyRates.outstationRates[cat].perDay,
                      companyRates.outstationRates[cat].extraKm,
                      companyRates.outstationRates[cat].bata,
                    ].map((val, idx) => (
                      <td key={idx} className="py-2.5 px-2">
                        <span className="inline-flex items-center justify-center min-w-[64px] px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200/70">
                          {val}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
