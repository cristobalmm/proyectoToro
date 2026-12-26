import "server-only";
import { createHmac } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/** Límite de intentos por persona (ADR 0042). El conteo vive en la base: en Vercel cada petición puede ir a otra máquina. */
export const RATE_LIMITS = {
  /** Códigos pedidos para un mismo correo. */
  login_send: { max: 5, windowSeconds: 60 * 60 },
  /** Códigos probados para un mismo correo. La ventana dura lo mismo que un código (15 minutos). */
  login_verify: { max: 10, windowSeconds: 15 * 60 },
  /** Links de calendario probados o releídos por una cuenta. Alcanza para conectar los 10 con varios errores. */
  calendar_link: { max: 20, windowSeconds: 60 * 60 },
} as const;

export type RateBucket = keyof typeof RATE_LIMITS;

type Take = (args: { p_bucket: string; p_key_hash: string; p_max: number; p_window_seconds: number }) => PromiseLike<{
  data: unknown;
  error: { code?: string; message: string } | null;
}>;

/** HMAC con la secret key: en la base no queda el correo, y sin la llave no se puede averiguar probando correos. */
export function rateKeyHash(bucket: RateBucket, key: string, secret: string): string {
  return createHmac("sha256", secret).update(`rate-limit-v1:${bucket}:${key}`).digest("hex");
}

/**
 * Anota un intento y dice si se permite. Si el conteo falla (falta la migración 0025, la base no responde), se
 * PERMITE y queda en el log: un problema del contador no puede dejar a nadie fuera de su cuenta. Los límites propios
 * de Supabase siguen activos igual.
 */
export async function allowAttempt(bucket: RateBucket, key: string, take: Take = adminTake): Promise<boolean> {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) return true;
  const { max, windowSeconds } = RATE_LIMITS[bucket];
  try {
    const { data, error } = await take({
      p_bucket: bucket,
      p_key_hash: rateKeyHash(bucket, key, secret),
      p_max: max,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("[limite] no se pudo contar", bucket, error.code ?? "sin código");
      return true;
    }
    return data !== false;
  } catch {
    console.error("[limite] no se pudo contar", bucket);
    return true;
  }
}

const adminTake: Take = (args) => createAdminClient().rpc("take_rate_limit", args).abortSignal(AbortSignal.timeout(2000));
