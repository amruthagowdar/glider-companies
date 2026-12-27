import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import toast from 'react-hot-toast'
import { Lock, Mail, ArrowRight, Eye, EyeOff } from 'lucide-react'

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!email.trim() || !password.trim()) {
      toast.error('Please fill all required fields', { position: 'top-right' })
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error('Please enter a valid email address', { position: 'top-right' })
      return
    }

    setIsLoading(true)

    try {
      await login(email, password)
      let welcomeName = 'Company Portal'
      try {
        const stored = JSON.parse(sessionStorage.getItem('user') || '{}')
        if (stored?.companyName) welcomeName = stored.companyName
      } catch {}
      toast.success(`Welcome back, ${welcomeName}!`)
      navigate('/')
    } catch (err: any) {
      toast.error(err?.message || 'Invalid company email or password.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row">
      {/* Left 60%: Full-height Deep Charcoal Black (#171717) with Executive Car & Route Art */}
      <div className="hidden lg:flex lg:w-[60%] bg-[#171717] text-[#F3EEE9] p-12 xl:p-16 flex-col justify-between relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(243,238,233,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(243,238,233,0.06) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div className="pointer-events-none absolute -top-28 -right-28 w-80 h-80 rounded-full bg-[#F4770B]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#F4770B]/10 blur-3xl" />

        <div />

        {/* Center Minimalist Executive Car & Route Illustration */}
        <div className="relative z-10 flex items-center justify-center my-auto py-8">
          <svg
            viewBox="0 0 560 320"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full max-w-xl"
            aria-hidden="true"
          >
            {/* Horizon road line */}
            <line
              x1="48"
              y1="238"
              x2="512"
              y2="238"
              stroke="#F3EEE9"
              strokeOpacity="0.22"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <line
              x1="120"
              y1="252"
              x2="440"
              y2="252"
              stroke="#F4770B"
              strokeOpacity="0.35"
              strokeWidth="1.5"
              strokeDasharray="10 10"
              strokeLinecap="round"
            />

            {/* Elevated route arc from pickup node to destination pin */}
            <path
              d="M84 205 C 145 92, 295 72, 464 118"
              stroke="#F4770B"
              strokeOpacity="0.75"
              strokeWidth="2"
              strokeDasharray="6 6"
            />
            {/* Origin Node */}
            <circle cx="84" cy="205" r="7" fill="#171717" stroke="#F4770B" strokeWidth="2.2" />
            <circle cx="84" cy="205" r="2.8" fill="#F4770B" />
            {/* Destination Pin */}
            <path
              d="M464 84 C454 84 446 92 446 102 C446 115 464 130 464 130 C464 130 482 115 482 102 C482 92 474 84 464 84 Z"
              fill="#171717"
              stroke="#F4770B"
              strokeWidth="2.2"
            />
            <circle cx="464" cy="102" r="4.2" fill="#F4770B" />

            {/* Sleek Executive Sedan Silhouette */}
            <path
              d="M158 216 L174 216 C178 201 190 192 204 192 C218 192 230 201 234 216 L326 216 C330 201 342 192 356 192 C370 192 382 201 386 216 L406 216 C414 216 418 210 418 202 L416 192 C414 184 404 178 386 175 L344 168 L308 142 C298 135 286 132 272 132 L228 132 C212 132 198 139 188 150 L166 172 C154 175 146 183 145 194 L145 204 C145 211 150 216 158 216 Z"
              fill="#1F1F1F"
              stroke="#F3EEE9"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Cabin Windows */}
            <path
              d="M196 170 L214 146 C220 142 226 140 234 140 L268 140 L268 170 Z"
              stroke="#F3EEE9"
              strokeOpacity="0.65"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M278 140 L294 140 C301 140 307 143 313 148 L334 170 L278 170 Z"
              stroke="#F3EEE9"
              strokeOpacity="0.65"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            {/* Headlight & Taillight Orange Accents */}
            <path d="M402 184 L413 187" stroke="#F4770B" strokeWidth="3" strokeLinecap="round" />
            <path d="M148 186 L158 186" stroke="#F4770B" strokeWidth="2.5" strokeLinecap="round" />
            {/* Wheels */}
            <circle cx="204" cy="216" r="21" fill="#171717" stroke="#F3EEE9" strokeWidth="2.2" />
            <circle cx="204" cy="216" r="9" stroke="#F4770B" strokeWidth="2" />
            <circle cx="356" cy="216" r="21" fill="#171717" stroke="#F3EEE9" strokeWidth="2.2" />
            <circle cx="356" cy="216" r="9" stroke="#F4770B" strokeWidth="2" />
          </svg>
        </div>

        {/* Bottom Attribution (no thin border line) */}
        <div className="relative z-10 text-xs text-[#F3EEE9]/75">
          <span className="font-semibold">Designed &amp; Developed By Xternal</span>
        </div>
      </div>

      {/* Right 40%: Full-height Soft Warm Ivory (#F3EEE9) + Vibrant Orange (#F4770B) */}
      <div className="w-full lg:w-[40%] min-h-screen bg-[#F3EEE9] text-[#171717] flex items-center justify-center p-6 sm:p-12">
        <div className="max-w-md w-full space-y-7">
          {/* Brand Header */}
          <div className="flex items-center gap-3.5 pb-6 border-b border-[#171717]/15">
            <img
              src="/logo.png"
              alt="Glider Company Logo"
              className="w-12 h-12 rounded-2xl object-cover shadow-sm shrink-0"
            />
            <div>
              <h1 className="text-2xl font-extrabold text-[#171717] tracking-tight">
                Glider Company
              </h1>
              <p className="text-xs font-semibold text-[#171717]/60">
                Sign in to your Corporate Portal
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#171717]/75 mb-1.5">
                Company Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#171717]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full pl-10 pr-4 py-3.5 rounded-xl text-sm font-medium bg-white border border-[#171717]/15 text-[#171717] placeholder:text-[#171717]/40 focus:border-[#F4770B] focus:ring-2 focus:ring-[#F4770B]/20 focus:outline-none transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#171717]/75 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#171717]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-11 py-3.5 rounded-xl text-sm font-medium bg-white border border-[#171717]/15 text-[#171717] placeholder:text-[#171717]/40 focus:border-[#F4770B] focus:ring-2 focus:ring-[#F4770B]/20 focus:outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#171717]/45 hover:text-[#171717] p-1"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 px-5 rounded-xl bg-[#F4770B] hover:bg-[#e06905] active:scale-[0.99] text-white font-extrabold text-sm shadow-md shadow-[#F4770B]/25 flex items-center justify-center gap-2 transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? (
                <span>Signing in...</span>
              ) : (
                <>
                  <span>Sign In to Company Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="pt-2 text-center">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#171717]/5 text-[11px] font-semibold text-[#171717]/65">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F4770B]" />
              Authorized Corporate Accounts Only
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
