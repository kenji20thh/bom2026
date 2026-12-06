"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clearSession, getRole, getToken, onAuthChange } from "@/lib/auth";

const LINKS = [
  { href: "/standings", label: "Standings" },
  { href: "/teams", label: "Teams" },
  { href: "/players", label: "Players" },
];

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);

  // The admin link only shows once the admin is signed in. Visitors never see a login.
  useEffect(() => {
    const read = () => setIsAdminUser(!!getToken() && getRole() === "admin");
    read();
    return onAuthChange(read);
  }, []);

  function logout() {
    clearSession();
    setOpen(false);
    router.replace("/");
  }

  const linkClass = (active: boolean) =>
    `chamfer-sm block px-5 py-2 font-display text-lg font-bold uppercase tracking-wider transition-colors ${
      active ? "bg-ember text-char" : "text-bone/70 hover:text-ember"
    }`;

  const links = isAdminUser
    ? [...LINKS, { href: "/admin", label: "Admin" }]
    : LINKS;

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-bone/10 bg-char/95 backdrop-blur-sm">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5">
        <Link
          href="/"
          className="flex h-14 items-center"
          onClick={() => setOpen(false)}
          aria-label="FFWS World Series"
        >
          <Image
            src="/download.png"
            alt="FFWS World Series"
            width={170}
            height={60}
            priority
            className="h-14 w-auto object-contain"
          />
        </Link>

        {/* Desktop */}
        <ul className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className={linkClass(pathname.startsWith(l.href))}
              >
                {l.label}
              </Link>
            </li>
          ))}
          {isAdminUser && (
            <li className="ml-2">
              <button
                type="button"
                onClick={logout}
                className="px-3 py-2 font-stat text-[11px] uppercase tracking-widest text-ash hover:text-ember"
              >
                Log out
              </button>
            </li>
          )}
        </ul>

        {/* Mobile toggle */}
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center text-bone md:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="relative block h-3.5 w-6">
            <span
              className={`absolute left-0 h-0.5 w-6 bg-current transition-all ${
                open ? "top-1.5 rotate-45" : "top-0"
              }`}
            />
            <span
              className={`absolute left-0 top-1.5 h-0.5 w-6 bg-current transition-opacity ${
                open ? "opacity-0" : "opacity-100"
              }`}
            />
            <span
              className={`absolute left-0 h-0.5 w-6 bg-current transition-all ${
                open ? "top-1.5 -rotate-45" : "top-3"
              }`}
            />
          </span>
        </button>
      </nav>

      {/* Mobile menu */}
      {open && (
        <div className="border-t border-bone/10 bg-char md:hidden">
          <ul className="mx-auto flex max-w-7xl flex-col gap-1 px-5 py-4">
            {links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className={linkClass(pathname.startsWith(l.href))}
                >
                  {l.label}
                </Link>
              </li>
            ))}
            {isAdminUser && (
              <li>
                <button
                  type="button"
                  onClick={logout}
                  className="px-5 py-2 font-stat text-[11px] uppercase tracking-widest text-ash hover:text-ember"
                >
                  Log out
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </header>
  );
}
