"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Unit } from "@/lib/format";

const PAGES = [
  {
    href: "/",
    label: "Scenario builder",
    icon: <><path d="M12 7v10M7 12h10" /><rect x="3" y="3" width="18" height="18" rx="5" /></>,
  },
  {
    href: "/training",
    label: "Training",
    icon: <><rect x="3" y="6" width="18" height="12" rx="6" /><rect x="8" y="10" width="8" height="4" rx="2" /></>,
  },
];

interface Props {
  unit: Unit;
  onUnit: (u: Unit) => void;
  children: ReactNode;
}

/** The frame around every screen: icon rail, top bar with page links and the BB/Chips toggle. */
export default function AppShell({ unit, onUnit, children }: Props) {
  const path = usePathname();
  return (
    <div className="shell">
      <nav className="rail" aria-label="Main">
        <div className="rail-logo" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24"><path d="M12 2C9 6 3 9.5 3 14a4.5 4.5 0 0 0 7.6 3.3c-.3 1.9-1 3.3-2.3 4.7h7.4c-1.3-1.4-2-2.8-2.3-4.7A4.5 4.5 0 0 0 21 14c0-4.5-6-8-9-12z" fill="#FFF" /></svg>
        </div>
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href} className="rail-btn" aria-label={p.label}
            aria-current={path === p.href ? "page" : undefined}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">{p.icon}</svg>
          </Link>
        ))}
        <span className="rail-btn" aria-label="Hand history (coming soon)" role="img" style={{ opacity: 0.4 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v4h4" /><path d="M12 8v4l3 2" /></svg>
        </span>
      </nav>

      <main className="main">
        <header className="topbar">
          <div className="brand">
            <span className="brand-name display">Goat<span>EV</span></span>
            <span className="eyebrow">Poker coach</span>
          </div>
          <nav className="segmented page-tabs" aria-label="Pages">
            {PAGES.map((p) => (
              <Link key={p.href} href={p.href} aria-current={path === p.href ? "page" : undefined}>{p.label}</Link>
            ))}
          </nav>
          <div className="segmented" role="group" aria-label="Show amounts in">
            <button type="button" aria-pressed={unit === "bb"} onClick={() => onUnit("bb")}>BB</button>
            <button type="button" aria-pressed={unit === "chips"} onClick={() => onUnit("chips")}>Chips</button>
          </div>
        </header>
        {children}
        <footer className="footer">
          <span>No real money. Just better decisions.</span>
          <span>Blinds $1 / $2 · 1 BB = $2</span>
        </footer>
      </main>
    </div>
  );
}
