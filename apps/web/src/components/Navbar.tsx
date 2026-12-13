"use client";

import {
  Bell,
  BriefcaseBusiness,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  FolderKanban,
  Gavel,
  LogOut,
  MessageSquare,
  Settings,
  ShieldCheck,
  User,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatRelativeTime } from "@/lib/assignments";
import { useAuth } from "./AuthProvider";
import { useRealtime } from "./RealtimeProvider";
import { Avatar } from "./ui/Avatar";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { auth, logout } = useAuth();
  const {
    unreadMessageCount,
    unreadNotificationCount,
    recentNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useRealtime();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setMenuOpen(false);
    setNotifOpen(false);
  }

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const username = auth?.profile?.username;
  const fullName = auth?.profile?.fullName ?? "Student";

  return (
    <header className="sticky top-0 z-40 px-4 pt-4 sm:px-6">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-full border border-[#E7E5E0] bg-white/92 px-3 py-2 shadow-[0_6px_24px_rgba(23,23,23,0.06)] backdrop-blur-md">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-full py-1 pl-1.5 pr-3 transition-colors hover:bg-[#F4F3EF]"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#171717] bg-[#C8F36A] text-xs font-bold text-[#171717]"
          >
            C
          </span>
          <span className="text-sm font-semibold tracking-tight text-[#171717]">CampusOS</span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-1 sm:flex">
          <Link
            href="/"
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              pathname === "/"
                ? "bg-[#C8F36A] text-[#171717]"
                : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
            }`}
          >
            Home
          </Link>

          {auth && (
            <Link
              href="/assignments"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/assignments")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              Assignments
            </Link>
          )}

          {auth && (
            <Link
              href="/my-requests"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/my-requests")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              My Requests
            </Link>
          )}

          {auth && (
            <Link
              href="/my-bids"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/my-bids") || pathname.startsWith("/agreements")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              My Bids
            </Link>
          )}

          {auth && (
            <Link
              href="/my-jobs"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/my-jobs") || pathname.startsWith("/jobs/")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              My Jobs
            </Link>
          )}

          {auth && (
            <Link
              href="/messages"
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/messages")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              <span>Messages</span>
              {unreadMessageCount > 0 && (
                <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#171717] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                  {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
                </span>
              )}
            </Link>
          )}

          {auth && (
            <Link
              href="/earnings"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/earnings")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              Earnings
            </Link>
          )}

          {auth && username && (
            <Link
              href={`/profile/${username}`}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/profile/")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              Profile
            </Link>
          )}

          {auth && auth.user.platformRole === "PLATFORM_ADMIN" && (
            <Link
              href="/admin"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/admin")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              Admin
            </Link>
          )}

          {auth && (
            <Link
              href="/settings/profile"
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                pathname.startsWith("/settings")
                  ? "bg-[#C8F36A] text-[#171717]"
                  : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
              }`}
            >
              Settings
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {!auth ? (
            <>
              <Link
                href="/login"
                className="rounded-full px-3.5 py-1.5 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F4F3EF]"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-[#171717] px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-[#2a2a2a]"
              >
                Join campus
              </Link>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setMenuOpen(false);
                  }}
                  aria-label="Notifications"
                  aria-expanded={notifOpen}
                  aria-haspopup="menu"
                  className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#E7E5E0] bg-[#FAFAF8] text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotificationCount > 0 && (
                    <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full border border-white bg-[#171717] px-1 py-0.5 text-[10px] font-semibold leading-none text-[#C8F36A]">
                      {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-80 overflow-hidden rounded-3xl border border-[#E7E5E0] bg-white shadow-xl sm:w-96"
                  >
                    <div className="flex items-center justify-between border-b border-[#F4F3EF] px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#171717]">Notifications</span>
                        {unreadNotificationCount > 0 && (
                          <span className="rounded-full bg-[#C8F36A] px-2 py-0.5 text-[11px] font-semibold text-[#171717]">
                            {unreadNotificationCount} new
                          </span>
                        )}
                      </div>
                      {unreadNotificationCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllNotificationsRead()}
                          className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#57534E] transition-colors hover:text-[#171717]"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="max-h-80 divide-y divide-[#F4F3EF] overflow-y-auto">
                      {recentNotifications.length === 0 ? (
                        <div className="px-4 py-8 text-center">
                          <p className="text-sm font-medium text-[#171717]">All caught up</p>
                          <p className="mt-1 text-xs text-[#78716C]">
                            Activity alerts for bids, jobs, and messages appear here.
                          </p>
                        </div>
                      ) : (
                        recentNotifications.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              if (!item.isRead) {
                                void markNotificationRead(item.id);
                              }
                              router.push(item.actionUrl || "/notifications");
                            }}
                            className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#FAFAF8] ${
                              item.isRead ? "bg-white" : "bg-[#FAFDF2]"
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                item.isRead ? "bg-[#E7E5E0]" : "bg-[#171717]"
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="truncate text-xs font-semibold text-[#171717]">
                                  {item.title}
                                </p>
                                <span className="shrink-0 text-[11px] text-[#78716C]">
                                  {formatRelativeTime(item.createdAt)}
                                </span>
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-xs text-[#57534E]">
                                {item.body}
                              </p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>

                    <div className="border-t border-[#F4F3EF] bg-[#FAFAF8] px-4 py-2.5 text-center">
                      <Link
                        href="/notifications"
                        className="text-xs font-semibold text-[#171717] hover:underline"
                      >
                        View all notifications
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen((prev) => !prev);
                    setNotifOpen(false);
                  }}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex cursor-pointer items-center gap-2 rounded-full border border-[#E7E5E0] bg-[#FAFAF8] py-1 pl-1 pr-3 transition-colors hover:bg-[#F4F3EF]"
                >
                  <Avatar name={fullName} imageUrl={auth.profile?.profileImageUrl} size="sm" />
                  <span className="hidden max-w-[120px] truncate text-xs font-medium text-[#171717] sm:inline">
                    {fullName}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#57534E]" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 rounded-3xl border border-[#E7E5E0] bg-white p-2 shadow-xl"
                  >
                    <div className="border-b border-[#F4F3EF] px-3 py-2.5">
                      <p className="truncate text-sm font-semibold text-[#171717]">{fullName}</p>
                      <p className="truncate text-xs text-[#78716C]">@{username}</p>
                    </div>

                    <div className="mt-1.5 space-y-0.5">
                      <Link
                        href="/assignments"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF] sm:hidden"
                      >
                        <BriefcaseBusiness className="h-4 w-4 text-[#57534E]" />
                        Assignment Marketplace
                      </Link>

                      <Link
                        href="/my-requests"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF] sm:hidden"
                      >
                        <ClipboardList className="h-4 w-4 text-[#57534E]" />
                        My Requests
                      </Link>

                      <Link
                        href="/my-bids"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF] sm:hidden"
                      >
                        <Gavel className="h-4 w-4 text-[#57534E]" />
                        My Bids & Agreements
                      </Link>

                      <Link
                        href="/my-jobs"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF] sm:hidden"
                      >
                        <FolderKanban className="h-4 w-4 text-[#57534E]" />
                        My Jobs
                      </Link>

                      <Link
                        href="/messages"
                        role="menuitem"
                        className="flex items-center justify-between rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF] sm:hidden"
                      >
                        <span className="flex items-center gap-2.5">
                          <MessageSquare className="h-4 w-4 text-[#57534E]" />
                          Messages
                        </span>
                        {unreadMessageCount > 0 && (
                          <span className="rounded-full bg-[#171717] px-2 py-0.5 text-[11px] font-semibold text-white">
                            {unreadMessageCount}
                          </span>
                        )}
                      </Link>

                      <Link
                        href="/notifications"
                        role="menuitem"
                        className="flex items-center justify-between rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Bell className="h-4 w-4 text-[#57534E]" />
                          Notifications
                        </span>
                        {unreadNotificationCount > 0 && (
                          <span className="rounded-full bg-[#C8F36A] px-2 py-0.5 text-[11px] font-semibold text-[#171717]">
                            {unreadNotificationCount}
                          </span>
                        )}
                      </Link>

                      <Link
                        href="/earnings"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                      >
                        <Wallet className="h-4 w-4 text-[#57534E]" />
                        Earnings & Payouts
                      </Link>

                      {auth.user.platformRole === "PLATFORM_ADMIN" && (
                        <Link
                          href="/admin"
                          role="menuitem"
                          className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm font-medium text-[#171717] transition-colors hover:bg-[#C8F36A]/45"
                        >
                          <ShieldCheck className="h-4 w-4 text-[#171717]" />
                          Admin Console
                        </Link>
                      )}

                      {username && (
                        <Link
                          href={`/profile/${username}`}
                          role="menuitem"
                          className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                        >
                          <User className="h-4 w-4 text-[#57534E]" />
                          Public profile
                        </Link>
                      )}

                      <Link
                        href="/settings/profile"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                      >
                        <Settings className="h-4 w-4 text-[#57534E]" />
                        Edit profile
                      </Link>

                      <Link
                        href="/settings/account"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-2xl px-3 py-2 text-sm text-[#171717] transition-colors hover:bg-[#F4F3EF]"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#57534E]" />
                        Account & security
                      </Link>
                    </div>

                    <div className="mt-1.5 border-t border-[#F4F3EF] pt-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void logout()}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-2xl px-3 py-2 text-sm font-medium text-[#991B1B] transition-colors hover:bg-[#FFF1F1]"
                      >
                        <LogOut className="h-4 w-4" />
                        Log out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
