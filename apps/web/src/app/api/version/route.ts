/**
 * Versión publicada (el commit del deploy). Estática: la sirve el CDN de cada deploy, sin gastar funciones.
 * La usa el aviso de versión nueva (components/nav/UpdatePrompt).
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json({ version: process.env.NEXT_PUBLIC_BUILD_SHA ?? "dev" });
}
