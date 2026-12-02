"use client";

import { ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function SettingsTabs() {
  const pathname = usePathname();

  const tabs = [
    {
      href: "/settings/profile",
      label: "Profile settings",
      icon: User,
      active: pathname === "/settings/profile",
    },
    {
      href: "/settings/account",
      label: "Account & verification",
      icon: ShieldCheck,
      active: pathname === "/settings/account",
    },
  ];

  return (
    <div className="inline-flex flex-wrap gap-1.5 rounded-full border border-[#E7E5E0] bg-white p-1.5 shadow-2xs">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              tab.active
                ? "bg-[#C8F36A] text-[#171717]"
                : "text-[#57534E] hover:bg-[#F4F3EF] hover:text-[#171717]"
            }`}
          >
            <Icon className="h-4 w-4" />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
