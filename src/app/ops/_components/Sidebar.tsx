"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/brand";

type Counts = { open: number; safety: number; archetypes: number };

const GROUPS: {
  label: string;
  items: {
    href: string;
    label: string;
    icon: string;
    badge?: keyof Counts;
    tone?: string;
  }[];
}[] = [
  {
    label: "Monitor",
    items: [
      { href: "/ops", label: "Overview", icon: "▦" },
      { href: "/ops/slates", label: "Slate explorer", icon: "◇" },
      { href: "/ops/segments", label: "Segments", icon: "◧" },
      {
        href: "/ops/archetypes",
        label: "Archetypes",
        icon: "≡",
        badge: "archetypes",
      },
    ],
  },
  {
    label: "Act",
    items: [
      {
        href: "/ops/decisions",
        label: "Decisions",
        icon: "◈",
        badge: "open",
        tone: "var(--gold)",
      },
      {
        href: "/ops/safety",
        label: "Safety",
        icon: "⚠",
        badge: "safety",
        tone: "var(--red)",
      },
    ],
  },
  {
    label: "Reference",
    items: [{ href: "/ops/framework", label: "Framework", icon: "§" }],
  },
];

export function Sidebar({ counts }: { counts: Counts }) {
  const path = usePathname();

  return (
    <aside className="ops-side">
      <div className="mb-3 hidden px-2 lg:block">
        <Wordmark sub="Console" />
      </div>

      {GROUPS.map((g) => (
        <div key={g.label} className="contents lg:block">
          <div className="nav-group">{g.label}</div>
          {g.items.map((it) => {
            const active =
              it.href === "/ops" ? path === "/ops" : path.startsWith(it.href);
            const n = it.badge ? counts[it.badge] : 0;
            return (
              <Link
                key={it.href}
                href={it.href}
                className="nav-item"
                data-active={active}
                aria-current={active ? "page" : undefined}
              >
                <span
                  className="w-3 text-center text-xs"
                  style={{ color: active ? "var(--accent)" : undefined }}
                >
                  {it.icon}
                </span>
                {it.label}
                {it.badge && n > 0 && (
                  <span
                    className="nav-badge mono"
                    style={{
                      background: it.tone
                        ? `color-mix(in srgb, ${it.tone} 22%, transparent)`
                        : "var(--panel-2)",
                      color: it.tone ?? "var(--muted)",
                    }}
                  >
                    {n}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}

      <div className="mt-auto hidden pt-4 lg:block">
        <Link href="/" className="nav-item">
          <span className="w-3 text-center text-xs">←</span>
          Exit console
        </Link>
      </div>
    </aside>
  );
}
