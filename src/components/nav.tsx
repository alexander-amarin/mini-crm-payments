"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [["/", "Хто не оплатив"], ["/invoices", "Рахунки"], ["/clients", "Клієнти"]] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Розділи" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-[1.35fr_1fr_1fr] border-t border-line bg-white pb-[env(safe-area-inset-bottom)] sm:static sm:flex sm:gap-1 sm:border-0 sm:bg-transparent sm:pb-0">
      {LINKS.map(([href, text]) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`flex min-h-14 items-center justify-center border-t-2 px-2 text-sm sm:min-h-11 sm:rounded-lg sm:border-0 sm:px-4 ${active ? "border-brand font-semibold text-brand sm:bg-white/15 sm:text-white" : "border-transparent text-muted sm:text-white/75 sm:hover:text-white"}`}>
            {text}
          </Link>
        );
      })}
    </nav>
  );
}
