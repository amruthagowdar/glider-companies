import React, { useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './contexts/AuthContext'
import { fetchVendorCompanyLocationFromNeon } from './lib/neonClient'
import { AppLayout } from './components/layout/AppLayout'
import { LoadingState } from './components/ui/LoadingState'
import { LoginPage } from './pages/LoginPage'
import { ShareLocationPage } from './pages/ShareLocationPage'
import { DashboardPage } from './pages/DashboardPage'
import { RentACabPage } from './pages/RentACabPage'
import { TripsPage } from './pages/TripsPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { ReportsPage } from './pages/ReportsPage'
import { SettingsPage } from './pages/SettingsPage'

const SettingsRouteGuard: React.FC = () => {
  const { user } = useAuth()
  if (!(user as any)?.garageToGarageEnabled) {
    return <Navigate to="/" replace />
  }
  return <SettingsPage />
}

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth()

  useEffect(() => {
    if (isAuthenticated) {
      fetchVendorCompanyLocationFromNeon()
    }
  }, [isAuthenticated])

  if (isLoading) {
    return <LoadingState message="Authenticating company credentials..." />
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

export const App: React.FC = () => {
  return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/share-location" element={<ShareLocationPage />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="rent-a-cab" element={<RentACabPage />} />
          <Route path="trips" element={<TripsPage />} />
          <Route path="bookings" element={<TripsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings" element={<SettingsRouteGuard />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
  )
}

export default App
