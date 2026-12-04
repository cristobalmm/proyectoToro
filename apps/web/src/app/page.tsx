import { RULES } from "@coach/core";

// Fase 0: página mínima que demuestra que el monorepo está conectado
// (importa una constante desde packages/core).
export default function Home() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-6 py-12">
      <h1 className="text-3xl font-semibold">proyectoToro 🏊🎾</h1>
      <p className="text-neutral-600">
        Tu coach deportivo adaptativo. Fase 0: el esqueleto está funcionando.
      </p>
      <section className="rounded-xl border border-neutral-200 bg-white p-4">
        <h2 className="mb-2 font-medium">Reglas cargadas desde @coach/core</h2>
        <ul className="space-y-1 text-sm text-neutral-700">
          <li>Aumento máx. de carga semanal: {RULES.maxWeeklyLoadIncrease * 100}%</li>
          <li>Días de descanso mínimos: {RULES.minRestDaysPerWeek}</li>
          <li>Máx. días intensos seguidos: {RULES.maxConsecutiveHardDays}</li>
        </ul>
      </section>
    </main>
  );
}
