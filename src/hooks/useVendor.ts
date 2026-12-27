import { useQuery } from '@tanstack/react-query'
import { vendorApi } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import type { Wallet } from '../types'

export function useWallet() {
  const { user } = useAuth()
  const companyId = user?.companyId || ''
  return useQuery<Wallet>({
    queryKey: ['wallet', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const res = await vendorApi.getWallet()
      const data = res.data?.data || res.data || {}
      return {
        ...data,
        balance: parseFloat(data.balance ?? 0),
      }
    },
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  })
}

export function useNotificationCount() {
  const { user } = useAuth()
  const companyId = user?.companyId || ''
  return useQuery<number>({
    queryKey: ['notifications', 'unread-count', companyId],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const res = await vendorApi.getNotifications({ isRead: 'false', limit: '1' })
      const data = res.data?.data || res.data || {}
      return typeof res.data?.total === 'number' ? res.data.total : (data.total || 0)
    },
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  })
}
