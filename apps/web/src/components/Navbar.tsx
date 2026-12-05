"use client";

import {
  BriefcaseBusiness,
  ChevronDown,
  ClipboardList,
  FolderKanban,
  Gavel,
  LogOut,
  Settings,
  ShieldCheck,
  User,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { Avatar } from "./ui/Avatar";

export function Navbar() {
  const pathname = usePathname();
  const { auth, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const menuRef = useRef<HTMLDivElement>(null);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const username = auth?.profile?.username;
  const fullName = auth?.profile?.fullName ?? "Student";

  return (
    <header className="sticky top-0 z-40 px-4 pt-4 sm:px-6">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 rounded-full border border-[#E7E5E0] bg-white/92 px-3 py-2 shadow-[0_6px_24px_rgba(23,23,23,0.06)] backdrop-blur-md">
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
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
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
          )}
        </div>
      </div>
    </header>
  );
}
