/** Último remarketing que recibió un lead (enviado, en cola o programado). */
export type LastRemarketing = { at: string; name: string; status?: string; inColumn: boolean; repliedAt?: string | null };

/** «hoy», «ayer», «hace 3 días», «hace 2 sem». */
export function remarketingAgo(at: string, now = Date.now()): string {
  const days = Math.floor((now - new Date(at).getTime()) / 86_400_000);
  if (!Number.isFinite(days) || days <= 0) return new Date(at).getTime() > now ? "programado" : "hoy";
  if (days === 1) return "ayer";
  if (days < 14) return `hace ${days} días`;
  return `hace ${Math.floor(days / 7)} sem`;
}

/** ¿Contestó después del remarketing? «replied», «waiting» (aún no) o «previous» (fue en otra columna). */
export const remarketingState = (last: LastRemarketing): "replied" | "waiting" | "previous" =>
  last.repliedAt ? "replied" : last.inColumn ? "waiting" : "previous";

/** Texto de la etiqueta en la tarjeta: «📣 hace 2 días · remarketin120 · ✅ respondió» / «· sin respuesta». */
export function remarketingBadge(last: LastRemarketing, now = Date.now()): string {
  const base = `📣 ${remarketingAgo(last.at, now)} · ${last.name}`;
  const state = remarketingState(last);
  if (state === "replied") return `${base} · ✅ respondió`;
  if (state === "waiting" && new Date(last.at).getTime() <= now) return `${base} · sin respuesta`;
  return base;
}

/** Filtros del tablero: ¿recibió remarketing en su columna actual? */
export const remarketedHere = (last?: LastRemarketing | null) => Boolean(last?.inColumn);
