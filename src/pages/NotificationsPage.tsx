import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  Bell,
  CheckCheck,
  Clock,
  Plus,
  Send,
  X,
  ArrowUpRight,
  ShieldAlert,
  Info,
  AlertCircle,
  MessageSquare,
  Shield,
  Users,
} from 'lucide-react'
import { vendorApi } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import { formatDateTime } from '../lib/utils'

interface VendorNotificationItem {
  id: string
  title: string
  message: string
  type: string
  senderName?: string
  senderRole?: string
  recipientGroup?: string
  recipientName?: string
  isSentByMe?: boolean
  isRead: boolean
  createdAt: string
}

interface ChatMessageItem {
  id: string
  channel: string
  senderName: string
  senderRole: string
  recipientName?: string
  message: string
  createdAt: string
}

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const companyId = user?.companyId || 'none'
  const directChannel = `vendor-${companyId}`

  const [activeTab, setActiveTab] = useState<'notifications' | 'chat'>('notifications')
  const [filterType, setFilterType] = useState<string>('')
  const [isComposeOpen, setIsComposeOpen] = useState(false)
  const [form, setForm] = useState({
    title: '',
    message: '',
    type: 'INFO',
  })

  const [selectedChannel, setSelectedChannel] = useState<'direct' | 'all-vendors'>('direct')
  const [chatInput, setChatInput] = useState('')
  const activeChannelId = selectedChannel === 'all-vendors' ? 'all-vendors' : directChannel

  const { data, isLoading } = useQuery<{ data: VendorNotificationItem[]; total: number }>({
    queryKey: ['notifications', companyId, filterType],
    enabled: Boolean(user?.companyId),
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const params: Record<string, string> = { limit: '100' }
      if (filterType) params.type = filterType
      const res = await vendorApi.getNotifications(params)
      const list = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
        ? res.data
        : []
      return {
        data: list,
        total: res.data?.total || list.length,
      }
    },
  })

  const { data: chatData, isLoading: chatLoading } = useQuery<ChatMessageItem[]>({
    queryKey: ['vendor-chat', companyId, activeChannelId],
    enabled: activeTab === 'chat' && Boolean(user?.companyId),
    refetchInterval: 5_000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const res = await vendorApi.getChatMessages(activeChannelId)
      const list = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
        ? res.data
        : []
      return list
    },
  })

  const sendMutation = useMutation({
    mutationFn: async (payload: { title: string; message: string; type: string }) => {
      return (await vendorApi.createNotification(payload)).data
    },
    onSuccess: () => {
      toast.success('Notification sent to Admin')
      setForm({ title: '', message: '', type: 'INFO' })
      setIsComposeOpen(false)
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to send notification')
    },
  })

  const sendChatMutation = useMutation({
    mutationFn: async (payload: { channel: string; message: string }) => {
      return (await vendorApi.sendChatMessage(payload)).data
    },
    onSuccess: () => {
      setChatInput('')
      queryClient.invalidateQueries({ queryKey: ['vendor-chat', companyId, activeChannelId] })
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to send message')
    },
  })

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      return (await vendorApi.markNotificationRead(id)).data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      return (await vendorApi.markAllRead()).data
    },
    onSuccess: () => {
      toast.success('All notifications marked as read')
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  const handleSendSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title.trim() || !form.message.trim()) {
      toast.error('Please enter both title and message')
      return
    }
    sendMutation.mutate(form)
  }

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatInput.trim()) return
    sendChatMutation.mutate({
      channel: activeChannelId,
      message: chatInput.trim(),
    })
  }

  const notifications = Array.isArray(data?.data) ? data.data : []
  const chatMessages = Array.isArray(chatData) ? chatData : []

  const getTypeIcon = (type: string) => {
    const t = String(type || 'INFO').toUpperCase()
    if (t === 'ERROR') return <ShieldAlert className="w-4 h-4 text-rose-600" />
    if (t === 'ALERT') return <AlertCircle className="w-4 h-4 text-amber-600" />
    return <Info className="w-4 h-4 text-sky-600" />
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Notifications &amp; Admin Chat
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Admin announcements, direct notifications, and live chat with the Admin team
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {activeTab === 'notifications' && (
            <>
              <button
                onClick={() => setIsComposeOpen(true)}
                className="btn-primary text-sm flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Notify Admin</span>
              </button>
              <button
                onClick={() => markAllReadMutation.mutate()}
                disabled={markAllReadMutation.isPending || notifications.length === 0}
                className="btn-secondary text-sm flex items-center gap-1.5"
              >
                <CheckCheck className="w-4 h-4 text-sky-700" />
                <span>Mark All Read</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Mode Tabs: Notifications vs Chat with Admin */}
      <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl w-fit">
        <button
          onClick={() => setActiveTab('notifications')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeTab === 'notifications'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>Notifications</span>
        </button>
        <button
          onClick={() => setActiveTab('chat')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeTab === 'chat'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Chat with Admin</span>
        </button>
      </div>

      {activeTab === 'notifications' ? (
        <>
          {/* Filter tabs */}
          <div className="flex flex-wrap gap-2 border-b border-sky-100 pb-2">
            {[
              { key: '', label: 'ALL NOTIFICATIONS' },
              { key: 'FROM_ADMIN', label: 'FROM ADMIN' },
              { key: 'SENT_TO_ADMIN', label: 'SENT TO ADMIN' },
              { key: 'ALERT', label: 'ALERTS' },
              { key: 'ERROR', label: 'URGENT' },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilterType(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  filterType === tab.key
                    ? 'bg-sky-900 text-white'
                    : 'text-slate-600 hover:bg-sky-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Notifications List */}
          <div className="card overflow-hidden divide-y divide-sky-50">
            {isLoading ? (
              <div className="p-12 text-center text-xs text-slate-400">Loading notifications...</div>
            ) : notifications.length === 0 ? (
              <div className="p-12 text-center">
                <Bell className="w-10 h-10 text-sky-200 mx-auto mb-2" />
                <p className="font-semibold text-slate-700 text-sm">No notifications found</p>
                <p className="text-xs text-slate-400 mt-1">
                  You are all caught up, or send a notification to Admin above.
                </p>
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex items-start justify-between gap-4 transition-colors ${
                    !n.isRead ? 'bg-sky-50/60' : 'bg-white hover:bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-2.5 h-2.5 rounded-full mt-1.5 flex-shrink-0 ${
                        !n.isRead ? 'bg-amber-500' : 'bg-transparent'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {getTypeIcon(n.type)}
                        <h4 className="font-semibold text-slate-800 text-sm">{n.title}</h4>
                        {n.isSentByMe ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <ArrowUpRight className="w-3 h-3" />
                            Sent to Admin
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                            From {n.senderName || 'Admin'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                      <div className="flex items-center gap-1.5 mt-2 text-[11px] text-slate-400">
                        <Clock className="w-3 h-3" />
                        <span>{formatDateTime(n.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  {!n.isRead && (
                    <button
                      onClick={() => markReadMutation.mutate(n.id)}
                      title="Mark as read"
                      className="text-xs text-sky-700 hover:text-sky-900 font-semibold flex-shrink-0 p-1"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        /* Live Chat with Admin */
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* Channels Sidebar */}
          <div className="card p-3 space-y-2 lg:col-span-1 h-fit">
            <p className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Admin Channels
            </p>
            <button
              onClick={() => setSelectedChannel('direct')}
              className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold transition flex items-center gap-2 ${
                selectedChannel === 'direct'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <p className="truncate font-bold">Direct Admin Support</p>
                <p
                  className={`text-[10px] truncate ${
                    selectedChannel === 'direct' ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  Private 1-on-1 with Admin
                </p>
              </div>
            </button>

            <button
              onClick={() => setSelectedChannel('all-vendors')}
              className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-semibold transition flex items-center gap-2 ${
                selectedChannel === 'all-vendors'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <p className="truncate font-bold">All Vendors Channel</p>
                <p
                  className={`text-[10px] truncate ${
                    selectedChannel === 'all-vendors' ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  Admin &amp; All Vendors
                </p>
              </div>
            </button>
          </div>

          {/* Chat Thread */}
          <div className="card lg:col-span-3 flex flex-col h-[520px] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {selectedChannel === 'direct'
                    ? 'Direct Admin Support'
                    : 'All Vendors Channel'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Synced live with Admin Portal ({user?.companyName || 'Vendor'})
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/30">
              {chatLoading ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  Loading messages...
                </div>
              ) : chatMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6">
                  <MessageSquare className="w-9 h-9 text-slate-300 mb-2" />
                  <p className="text-sm font-semibold text-slate-700">No messages yet</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Send a message below — Admin will see it live in their Chat tab.
                  </p>
                </div>
              ) : (
                chatMessages.map((m) => {
                  const isVendorSender =
                    String(m.senderRole || '').toUpperCase() === 'VENDOR' &&
                    String(m.senderName || '').toLowerCase() ===
                      String(user?.companyName || '').toLowerCase()
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isVendorSender ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        <span className="text-[10px] font-bold text-slate-600">
                          {isVendorSender ? 'You' : m.senderName}
                        </span>
                        <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                          {m.senderRole}
                        </span>
                      </div>
                      <div
                        className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed shadow-xs ${
                          isVendorSender
                            ? 'bg-slate-900 text-white rounded-br-sm'
                            : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                        }`}
                      >
                        {m.message}
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1 px-1">
                        {formatDateTime(m.createdAt)}
                      </span>
                    </div>
                  )
                })
              )}
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-3 border-t border-slate-100 bg-white flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a message to Admin..."
                className="flex-1 px-4 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-full placeholder:text-slate-400 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 transition-all"
              />
              <button
                type="submit"
                disabled={sendChatMutation.isPending || !chatInput.trim()}
                className="btn-primary rounded-full px-5 py-2.5 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Send Notification to Admin Modal */}
      {isComposeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <h3 className="text-base font-bold text-slate-900">Send Notification to Admin</h3>
                <p className="text-xs text-slate-500">
                  Delivered live to Admin Portal ({user?.companyName || 'Vendor'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsComposeOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Driver onboarding request / Wallet top-up query"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-xl placeholder:text-slate-400 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Priority / Type
                </label>
                <select
                  value={form.type}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 transition-all"
                >
                  <option value="INFO">Info (General Update)</option>
                  <option value="ALERT">Alert (Needs Attention)</option>
                  <option value="ERROR">Urgent (Critical Issue)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Message
                </label>
                <textarea
                  rows={4}
                  required
                  value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                  placeholder="Write your message for the Admin team..."
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-xl placeholder:text-slate-400 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 transition-all resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsComposeOpen(false)}
                  className="btn-secondary text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendMutation.isPending}
                  className="btn-primary text-sm flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  <span>{sendMutation.isPending ? 'Sending...' : 'Send to Admin'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
