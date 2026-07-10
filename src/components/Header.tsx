import { useState, useEffect } from "react";
import { Bell, LogOut, User as UserIcon, Check, Settings } from "lucide-react";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useSocket } from "../contexts/SocketContext.tsx";
import { api } from "../services/api.ts";
import { Notification } from "../types.ts";
import { motion, AnimatePresence } from "motion/react";

interface HeaderProps {
  activeWorkspaceName?: string;
  onOpenSettings?: () => void;
}

export default function Header({ activeWorkspaceName, onOpenSettings }: HeaderProps) {
  const { dbUser, signOut } = useAuth();
  const { socket } = useSocket();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const fetchNotifications = async () => {
    try {
      const response = await api.get("/users/notifications");
      if (response.data?.success) {
        setNotifications(response.data.data);
      }
    } catch (err) {
      console.error("Error fetching notifications:", err);
    }
  };

  useEffect(() => {
    if (dbUser) {
      fetchNotifications();
    }
  }, [dbUser]);

  // Handle real-time notifications
  useEffect(() => {
    if (socket && dbUser) {
      const handleNewNotification = (notif: Notification) => {
        setNotifications((prev) => [notif, ...prev]);
      };

      socket.on(`notification:${dbUser.id}`, handleNewNotification);

      return () => {
        socket.off(`notification:${dbUser.id}`, handleNewNotification);
      };
    }
  }, [socket, dbUser]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkAllRead = async () => {
    try {
      await api.put("/users/notifications");
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      console.error("Error marking all notifications read:", err);
    }
  };

  const handleMarkRead = async (id: number) => {
    try {
      await api.put(`/users/notifications/${id}`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
    } catch (err) {
      console.error("Error marking notification read:", err);
    }
  };

  return (
    <header className="h-16 border-b border-slate-200 bg-white px-8 flex items-center justify-between shrink-0 select-none">
      {/* Left section: Breadcrumbs */}
      <div className="flex items-center gap-4">
        <div className="flex items-center text-sm text-slate-500">
          <span className="font-semibold text-slate-900 tracking-tight text-md flex items-center gap-1.5 font-sans">
            <span className="bg-gradient-to-r from-blue-600 to-purple-600 text-transparent bg-clip-text font-extrabold">collab</span>
            <span className="text-slate-800 font-bold tracking-normal bg-slate-100 px-1.5 py-0.5 rounded text-xs">IDE</span>
          </span>
          {activeWorkspaceName && (
            <>
              <span className="mx-2">/</span>
              <span className="font-semibold text-slate-900">
                {activeWorkspaceName}
              </span>
            </>
          )}
        </div>
        <span className="flex items-center gap-1.5 px-2 py-0.5 bg-green-50 text-green-600 text-[10px] font-bold uppercase tracking-wider rounded border border-green-100">
          <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span> Live Sync
        </span>
      </div>

      {/* Right section: Actions */}
      <div className="flex items-center gap-4">
        {/* Notifications Icon with Badge */}
        <div className="relative">
          <button
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowProfileMenu(false);
            }}
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-lg transition-colors relative"
            id="notification-bell-btn"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 bg-blue-600 rounded-full ring-2 ring-white" />
            )}
          </button>

          {/* Notifications Dropdown */}
          <AnimatePresence>
            {showNotifications && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden"
              >
                <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                  <span className="text-xs font-semibold text-slate-700">Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-medium text-blue-600 hover:text-blue-800 transition-colors"
                    >
                      Mark all as read
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 text-xs">
                      No notifications yet
                    </div>
                  ) : (
                    notifications.map((notif) => (
                      <div
                        key={notif.id}
                        onClick={() => !notif.isRead && handleMarkRead(notif.id)}
                        className={`p-3.5 flex gap-3 transition-colors cursor-pointer ${
                          notif.isRead ? "bg-white" : "bg-blue-50/30 hover:bg-blue-50/50"
                        }`}
                      >
                        {notif.sender?.photoUrl ? (
                          <img
                            src={notif.sender.photoUrl}
                            alt=""
                            className="h-7 w-7 rounded-full object-cover shrink-0 ring-1 ring-slate-200"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="h-7 w-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 text-xs font-medium shrink-0">
                            {notif.sender?.name?.charAt(0).toUpperCase() || "?"}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-slate-800 leading-normal">
                            {notif.details?.message || "Notification received"}
                          </p>
                          <span className="text-[10px] text-slate-400 mt-1 block">
                            {new Date(notif.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        {!notif.isRead && (
                          <div className="self-center">
                            <span className="h-1.5 w-1.5 bg-blue-600 rounded-full block" />
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Profile Menu Dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setShowProfileMenu(!showProfileMenu);
              setShowNotifications(false);
            }}
            className="flex items-center gap-2 hover:bg-slate-50 p-1 rounded-lg transition-colors cursor-pointer"
            id="profile-dropdown-btn"
          >
            {dbUser?.photoUrl ? (
              <img
                src={dbUser.photoUrl}
                alt={dbUser.name || ""}
                className="h-8 w-8 rounded-lg object-cover ring-1 ring-slate-200"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="h-8 w-8 rounded-lg bg-blue-600 text-white font-semibold text-sm flex items-center justify-center">
                {dbUser?.name?.charAt(0).toUpperCase() || dbUser?.email.charAt(0).toUpperCase() || "?"}
              </div>
            )}
          </button>

          <AnimatePresence>
            {showProfileMenu && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden py-1"
              >
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50">
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    {dbUser?.name || "Active User"}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate mt-0.5">
                    {dbUser?.email}
                  </p>
                </div>

                <button
                  onClick={() => {
                    setShowProfileMenu(false);
                    onOpenSettings?.();
                  }}
                  className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                >
                  <Settings className="h-4 w-4 text-slate-400" />
                  Account Settings
                </button>

                <div className="border-t border-slate-100 my-1" />

                <button
                  onClick={() => {
                    setShowProfileMenu(false);
                    signOut();
                  }}
                  className="w-full px-4 py-2 text-left text-xs text-red-600 hover:bg-red-50 flex items-center gap-2.5 transition-colors font-medium"
                >
                  <LogOut className="h-4 w-4 text-red-400" />
                  Log Out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
