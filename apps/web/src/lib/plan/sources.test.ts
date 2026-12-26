import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { sourceLinks } from "./sources";

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../../../../${path}`, import.meta.url)), "utf8");
const research = read("docs/research/conocimiento-deportes.md");
/** Todo código entre comillas de los archivos de core cuyas fuentes se muestran. */
const shown = [
  ...new Set(["session-guide", "post-session", "gym"].flatMap((f) => [...read(`packages/core/src/${f}.ts`).matchAll(/"(F\d+)"/g)].map((m) => m[1]!))),
];

describe("sourceLinks", () => {
  it("finds the codes core uses", () => {
    expect(shown.length).toBeGreaterThan(30);
  });

  it.each(shown)("%s has a readable name and the link of the research document", (code) => {
    const [link] = sourceLinks([code]);
    expect(link, `falta ${code} en sources.ts`).toBeDefined();
    expect(link!.label).not.toMatch(/\bF\d+\b/);
    const entry = research.split("\n").find((l) => l.startsWith(`- **[${code}]**`));
    expect(entry?.trim().endsWith(` ${link!.url}`)).toBe(true);
  });

  it("does not repeat a source", () => {
    expect(sourceLinks(["F39", "F39"])).toHaveLength(1);
  });
});
