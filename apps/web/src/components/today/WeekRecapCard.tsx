import type { RecapView } from "@/lib/plan/recap-text";

/** Cierre de la semana (ADR 0039): qué hiciste cada día y qué trabajó, solo con lo que registraste. */
export function WeekRecapCard({ recap }: { recap: RecapView }) {
  return (
    <section aria-labelledby="recap-title" className="mx-6 mt-4 rounded-[22px] border-[1.5px] border-line bg-white p-[18px]">
      <p className="text-sm font-semibold text-muted">{recap.label}</p>
      <h2 id="recap-title" className="mt-0.5 font-display text-[26px] font-bold leading-tight">
        {recap.title}
      </h2>
      <p className="mt-1 text-[15px] leading-[1.45]">{recap.lead}</p>
      <dl className="mt-3 flex flex-col gap-2.5 text-[15px] leading-[1.45]">
        {recap.days.map((d) => (
          <div key={d.day}>
            <dt className="font-semibold">{d.day}</dt>
            {d.items.map((item) => (
              <dd key={item}>{item}</dd>
            ))}
          </div>
        ))}
      </dl>
      {recap.balance.map((line) => (
        <p key={line} className="mt-3 text-[15px] leading-[1.45]">
          {line}
        </p>
      ))}
      <p className="mt-3 text-[13px] leading-[1.4] text-muted">{recap.note}</p>
    </section>
  );
}
