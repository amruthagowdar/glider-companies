import React, { Suspense, lazy, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './contexts/AuthContext'
import { fetchVendorCompanyLocationFromNeon } from './lib/neonClient'
import { AppLayout } from './components/layout/AppLayout'
import { LoadingState } from './components/ui/LoadingState'

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })))
const ShareLocationPage = lazy(() => import('./pages/ShareLocationPage').then((m) => ({ default: m.ShareLocationPage })))
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const RentACabPage = lazy(() => import('./pages/RentACabPage').then((m) => ({ default: m.RentACabPage })))
const TripsPage = lazy(() => import('./pages/TripsPage').then((m) => ({ default: m.TripsPage })))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })))
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })))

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
    <Suspense fallback={<LoadingState message="Loading..." />}>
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
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default App
