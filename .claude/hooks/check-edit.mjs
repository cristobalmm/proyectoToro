#!/usr/bin/env node
// Hook de Claude Code (Fase 4, ROADMAP: "hooks: lint + typecheck automático"; ADR 0024). Corre después de cada
// Edit/Write: lint del archivo editado (si es de apps/web) y typecheck del monorepo. No bloquea la edición: si hay
// errores, se los entrega a Claude como contexto adicional (JSON en stdout), para que los corrija.
// Recibe por stdin el JSON del hook (tool_input.file_path). Usa Node para no depender de jq.
import { execFileSync } from "node:child_process";
import { relative, resolve } from "node:path";

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  let file = "";
  try {
    file = JSON.parse(input)?.tool_input?.file_path ?? "";
  } catch {
    // Sin JSON: solo typecheck.
  }
  // La raíz del proyecto, aunque la sesión esté en otra carpeta.
  const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
  const web = resolve(root, "apps/web");
  // Sin shell (execFileSync con argumentos): un nombre de archivo raro no puede ejecutar nada.
  const run = (cmd, args, cwd) => {
    try {
      execFileSync(cmd, args, { cwd, stdio: "pipe", encoding: "utf8", timeout: 50_000 });
      return "";
    } catch (e) {
      // Solo las líneas con errores (pnpm agrega ruido); si no hay, igual se avisa que falló.
      const text = `${e.stdout ?? ""}${e.stderr ?? ""}`;
      const errors = text
        .split("\n")
        .filter((l) => /error|✖|warning/i.test(l) && !/ERR_PNPM|ELIFECYCLE|File ignored/.test(l));
      return (errors.length ? errors : ["falló (sin detalle)"]).slice(0, 20).join("\n");
    }
  };
  const out = [];
  const abs = file ? resolve(root, file) : "";
  if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(abs) && abs.startsWith(web + "/")) {
    const lint = run("pnpm", ["exec", "eslint", relative(web, abs)], web);
    if (lint) out.push(`ESLint (${relative(root, abs)}):\n${lint}`);
  }
  // Sin -s: "pnpm -s" esconde la salida de tsc (el hook anterior callaba los errores).
  const types = run("pnpm", ["typecheck"], root);
  if (types) out.push(`Typecheck:\n${types}`);
  if (out.length) {
    process.stdout.write(
      JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: out.join("\n\n") } }) + "\n",
    );
  }
});
