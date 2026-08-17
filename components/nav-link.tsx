"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * A nav `Link` that knows whether it's the current route and draws a small
 * underline that slides in when it is. `SiteHeader` itself is an async
 * Server Component (it reads the session), so the one piece of client-only
 * state this needs — `usePathname()` — lives in this tiny wrapper instead of
 * forcing the whole header to become a Client Component.
 */
export function NavLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className: string;
}) {
  const pathname = usePathname();
  const active = pathname === href;

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`relative ${className}`}
    >
      {children}
      <span
        aria-hidden
        className={`absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-current transition-transform duration-300 ease-nivara ${
          active ? "scale-x-100" : "scale-x-0"
        }`}
      />
    </Link>
  );
}
