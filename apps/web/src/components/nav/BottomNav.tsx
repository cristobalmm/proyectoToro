"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BullLogo } from "@/components/brand/BullLogo";

const ITEMS = [
  { href: "/", label: "Inicio" },
  { href: "/progreso", label: "Progreso" },
  { href: "/coach", label: "Coach" },
  { href: "/configuracion", label: "Ajustes" },
] as const;

function Icon({ href, active }: { href: (typeof ITEMS)[number]["href"]; active: boolean }) {
  if (href === "/") return <BullLogo size={30} hole="#ffffff" lens={active ? "var(--btn)" : "#ffffff"} />;
  const common = { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: active ? 2.1 : 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (href === "/progreso") return <svg {...common}><path d="M3 20h18M6 16l4-5 3 3 5-7" /></svg>;
  if (href === "/coach") return <svg {...common}><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9.5h8M8 12.5h5" /></svg>;
  return (
    <svg {...common}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  );
}

/** Barra inferior. El toro es el botón de Inicio. Toma los colores del tema activo. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid h-[68px] max-w-[430px] grid-cols-4">
        {ITEMS.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-xs ${active ? "font-semibold text-ink" : "text-muted"}`}
              >
                <Icon href={item.href} active={active} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
