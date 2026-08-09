"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/today", label: "Today", icon: "◎" },
  { href: "/discover", label: "Discover", icon: "◇" },
  { href: "/goal", label: "Your goal", icon: "✎" },
];

export function TabBar() {
  const path = usePathname();

  return (
    <nav className="tabbar">
      <div className="mx-auto flex max-w-[30rem] items-stretch px-2 pb-[env(safe-area-inset-bottom)]">
        {TABS.map((t) => {
          const active = path === t.href || path.startsWith(`${t.href}/`);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className="relative flex flex-1 flex-col items-center gap-1 py-3 text-[11px] transition-colors"
              style={{ color: active ? "var(--text)" : "var(--faint)" }}
            >
              {active && (
                <span
                  className="absolute top-0 h-[2px] w-8 rounded-full"
                  style={{
                    background: "var(--sky)",
                    boxShadow: "0 0 10px var(--sky)",
                  }}
                />
              )}
              <span
                className="text-[15px] leading-none"
                style={{ color: active ? "var(--sky)" : undefined }}
              >
                {t.icon}
              </span>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
