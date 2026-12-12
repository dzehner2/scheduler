"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const links = [
  { href: "/dashboard", label: "Bookings" },
  { href: "/dashboard/phonebook", label: "Phone Book" },
  { href: "/dashboard/event-types", label: "Booking links" },
  { href: "/dashboard/calendars", label: "Calendars and settings" },
  { href: "/dashboard/footprint", label: "Footprint" },
];
const adminLinks = [
  { href: "/dashboard/users", label: "Users" },
  { href: "/dashboard/waitlist", label: "Waitlist" },
  { href: "/dashboard/bugs", label: "Bugs" },
];

/** Dashboard menu. On phones it folds behind a Menu button; `children` (sign out) goes at the end. */
export default function NavLinks({ admin = false, children }: { admin?: boolean; children?: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const all = admin ? [...links, ...adminLinks] : links;
  const current = all.find((l) => (l.href === "/dashboard" ? path === l.href : path.startsWith(l.href)));
  return (
    <>
      <button
        type="button"
        className="nav-toggle"
        aria-expanded={open}
        aria-controls="nav-menu"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="nav-toggle-bars" aria-hidden="true"><i /><i /><i /></span>
        {open ? "Close" : current ? current.label : "Menu"}
      </button>
      <div id="nav-menu" className={`nav-menu${open ? " open" : ""}`}>
        {all.map((l) => {
          const active = l === current;
          return (
            <Link key={l.href} href={l.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
              {l.label}
            </Link>
          );
        })}
        {children}
      </div>
    </>
  );
}
