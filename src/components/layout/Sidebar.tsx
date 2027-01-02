import React, { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Car,
  Navigation,
  Bell,
  BarChart3,
  ChevronRight,
  LogOut,
  Settings,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../contexts/AuthContext'
import { useNotificationCount } from '../../hooks/useVendor'

interface SidebarProps {
  isOpen: boolean
  onClose: () => void
}

const baseNavItems: Array<{
  name: string
  path: string
  icon: React.ComponentType<{ className?: string }>
  badge?: boolean
}> = [
  { name: 'Dashboard', path: '/', icon: LayoutDashboard },
  { name: 'Rent A Cab', path: '/rent-a-cab', icon: Car },
  { name: 'Bookings', path: '/trips', icon: Navigation },
  { name: 'Notifications', path: '/notifications', icon: Bell, badge: true },
  { name: 'Reports', path: '/reports', icon: BarChart3 },
]

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { user, logout } = useAuth()
  const g2gEnabled = Boolean((user as any)?.garageToGarageEnabled)
  const navItems: typeof baseNavItems = g2gEnabled
    ? [...baseNavItems, { name: 'Settings', path: '/settings', icon: Settings }]
    : baseNavItems
  const navigate = useNavigate()
  const { data: unreadCount = 0 } = useNotificationCount()
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)

  const handleLogoutClick = () => {
    setShowLogoutConfirm(true)
  }

  const confirmLogout = async () => {
    setShowLogoutConfirm(false)
    const displayName = user?.name || 'Harish'
    await logout()
    toast.success(`See you soon, ${displayName}!`)
    navigate('/login')
  }

  const handleNavClick = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onClose()
    }
  }

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 flex flex-col bg-white text-slate-800 border-r border-slate-200/90 shadow-[4px_0_24px_rgba(0,0,0,0.03)] transition-all duration-200 ease-in-out ${
          isOpen ? 'w-64 translate-x-0' : 'w-16 -translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand header */}
        <div className={`flex items-center ${isOpen ? 'justify-between px-5' : 'justify-center px-2'} h-20 border-b border-[#171717]/10 bg-white`}>
          <div
            onClick={!isOpen ? onClose : undefined}
            title={!isOpen ? 'Expand sidebar' : undefined}
            className={`flex items-center gap-2.5 min-w-0 ${!isOpen ? 'cursor-pointer' : ''}`}
          >
            <div className="flex items-center justify-center w-10 h-10 rounded-2xl bg-[#171717] shadow-sm p-1.5 flex-shrink-0">
              <img src="/logo.png" alt="Glider Logo" className="w-full h-full object-contain rounded-lg" />
            </div>
            {isOpen && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold tracking-tight text-xl text-[#171717]">Glider</span>
                  <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-full bg-[#F4770B] text-white">
                    Company
                  </span>
                </div>
                <p className="text-xs text-[#171717]/60 font-medium truncate max-w-[110px]">
                  {user?.companyName || 'Corporate Travel'}
                </p>
              </div>
            )}
          </div>
          {isOpen ? (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#171717]/50 hover:text-[#171717] hover:bg-[#F3EEE9] transition-colors flex-shrink-0 ml-1"
              title="Close sidebar"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              onClick={onClose}
              className="hidden lg:flex absolute -right-3 top-[68px] z-50 w-6 h-6 rounded-full bg-white border border-[#171717]/15 shadow-sm items-center justify-center text-[#171717] hover:text-[#F4770B] hover:border-[#F4770B] transition-colors"
              title="Open sidebar"
              aria-label="Open sidebar"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <div className={`flex-1 ${isOpen ? 'px-3' : 'px-2'} py-6 space-y-1.5 overflow-y-auto bg-white`}>
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              title={!isOpen ? item.name : undefined}
              onClick={handleNavClick}
              className={({ isActive }) =>
                `sidebar-link ${!isOpen ? 'justify-center px-0' : ''} ${isActive ? 'active' : ''}`
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon className={`w-5 h-5 flex-shrink-0 ${isActive ? 'text-white' : 'text-[#171717]/60 group-hover:text-[#F4770B]'}`} />
                  {isOpen && <span className="flex-1 tracking-tight">{item.name}</span>}
                  {isOpen && item.badge && unreadCount > 0 && (
                    <span className={`px-2 py-0.5 text-xs font-bold rounded-full ${
                      isActive ? 'bg-white text-[#F4770B]' : 'bg-[#F4770B] text-white'
                    }`}>
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </div>

        {/* User profile & Logout */}
        <div className={`${isOpen ? 'p-4' : 'p-2'} border-t border-[#171717]/10 bg-[#F3EEE9]/60`}>
          {isOpen && (
            <div className="flex items-center justify-between gap-3 mb-3 px-2">
              <div className="truncate">
                <p className="text-sm font-bold text-[#171717] truncate">
                  {user?.name || 'Company Admin'}
                </p>
                <p className="text-xs text-slate-500 font-medium truncate">{user?.email}</p>
              </div>
            </div>
          )}
          <button
            onClick={handleLogoutClick}
            title="Sign Out"
            className={`w-full flex items-center justify-center gap-2 ${isOpen ? 'px-4 py-2.5' : 'px-0 py-2.5'} rounded-full text-xs font-semibold text-rose-600 hover:text-white hover:bg-rose-600 transition-all border border-rose-200 bg-white hover:border-rose-600 shadow-sm active:scale-[0.98]`}
          >
            <LogOut className="w-4 h-4 flex-shrink-0" />
            {isOpen && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Logout Confirmation Modal */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
            onClick={() => setShowLogoutConfirm(false)}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center border border-[#E5DDD4] z-10 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-[#F3EEE9] text-[#171717] mx-auto flex items-center justify-center mb-4 border border-[#E5DDD4]">
              <LogOut className="w-5 h-5 text-[#F4770B]" />
            </div>
            <h3 className="text-lg font-bold text-[#171717] mb-1.5">
              Sign out of Company Portal?
            </h3>
            <p className="text-slate-500 text-xs mb-6 leading-relaxed">
              You are signed in as <span className="font-semibold text-[#171717]">{user?.name || 'Corporate User'}</span>. You will need to sign in again to access your bookings.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-[#F3EEE9] text-[#171717] text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                className="py-2.5 px-4 rounded-xl bg-[#171717] hover:bg-black text-white text-xs font-semibold shadow-sm transition"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
