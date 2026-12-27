import React, { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Navbar } from './Navbar'

export const AppLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024
    }
    return true
  })

  return (
    <div className="min-h-screen bg-[#F3EEE9] text-[#171717] flex flex-col">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen((p) => !p)} />

      <div className={`transition-all duration-200 flex flex-col flex-1 ${sidebarOpen ? 'lg:pl-64' : 'lg:pl-0'}`}>
        <Navbar
          sidebarOpen={sidebarOpen}
          onMenuClick={() => setSidebarOpen((prev) => !prev)}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
