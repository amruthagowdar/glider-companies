import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { authApi } from '../lib/api'
import { authenticateVendorFromNeon, fetchCompanyPortalFlagsFromNeon } from '../lib/neonClient'
import { queryClient } from '../lib/queryClient'
import toast from 'react-hot-toast'
import type { User } from '../types'

interface AuthContextType {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const storedUser = sessionStorage.getItem('user')
    const token = sessionStorage.getItem('accessToken')
    if (storedUser && storedUser !== 'undefined' && token && token !== 'undefined') {
      try {
        const parsed = JSON.parse(storedUser)
        if (parsed && typeof parsed === 'object') {
          setUser(parsed)
        }
      } catch {
        sessionStorage.removeItem('user')
        sessionStorage.removeItem('accessToken')
        sessionStorage.removeItem('refreshToken')
      }
    }
    setIsLoading(false)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const cleanEmail = email.toLowerCase().trim()

    // Authenticate strictly against Neon DB for active registered vendors only
    const neonUser = await authenticateVendorFromNeon(cleanEmail, password)
    if (neonUser) {
      queryClient.clear()
      sessionStorage.setItem('accessToken', `glide_vendor_${neonUser.companyId}`)
      sessionStorage.setItem('refreshToken', `glide_vendor_refresh_${neonUser.companyId}`)
      sessionStorage.setItem('user', JSON.stringify(neonUser))
      setUser(neonUser as unknown as User)
      return
    }

    throw new Error('Invalid email or password.')
  }, [])

  const logout = useCallback(async () => {
    try {
      const refreshToken = sessionStorage.getItem('refreshToken')
      if (refreshToken && refreshToken !== 'undefined') {
        await authApi.logout(refreshToken)
      }
    } catch {
      // ignore logout errors
    } finally {
      queryClient.clear()
      sessionStorage.clear()
      setUser(null)
    }
  }, [])

  useEffect(() => {
    const cid = (user as any)?.companyId
    if (!cid) return
    let cancelled = false
    const checkActive = async () => {
      const flags = await fetchCompanyPortalFlagsFromNeon(String(cid))
      if (cancelled) return
      if (!flags.isActive) {
        toast.error('Your account has been disabled by Admin.')
        await logout()
        return
      }
      const currentG2G = Boolean((user as any)?.garageToGarageEnabled)
      if (currentG2G !== flags.garageToGarageEnabled) {
        const updatedUser = {
          ...(user as any),
          garageToGarageEnabled: flags.garageToGarageEnabled,
        }
        sessionStorage.setItem('user', JSON.stringify(updatedUser))
        setUser(updatedUser as User)
      }
    }
    void checkActive()
    const timer = window.setInterval(() => {
      void checkActive()
    }, 15_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [user, logout])

  return (
    <AuthContext.Provider value={{ user, isLoading, isAuthenticated: !!user, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
