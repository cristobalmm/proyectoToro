import type { SourceLink } from "@/lib/plan/sources";

/** Los estudios detrás de lo que se muestra: cerrados, para quien quiera leerlos. */
export function SourceList({ links }: { links: SourceLink[] }) {
  if (links.length === 0) return null;
  return (
    <details className="mt-1 text-[13px] leading-[1.4] text-muted">
      <summary className="flex min-h-11 cursor-pointer items-center underline">¿De dónde sale esto?</summary>
      <p>Se abren en otra pestaña. La mayoría está en inglés.</p>
      <ul className="flex flex-col">
        {links.map((l) => (
          <li key={l.url}>
            <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center py-1 underline">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
