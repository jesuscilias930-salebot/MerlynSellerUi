/** Último remarketing que recibió un lead (enviado, en cola o programado). */
export type LastRemarketing = { at: string; name: string; status?: string; inColumn: boolean };

/** «hoy», «ayer», «hace 3 días», «hace 2 sem». */
export function remarketingAgo(at: string, now = Date.now()): string {
  const days = Math.floor((now - new Date(at).getTime()) / 86_400_000);
  if (!Number.isFinite(days) || days <= 0) return new Date(at).getTime() > now ? "programado" : "hoy";
  if (days === 1) return "ayer";
  if (days < 14) return `hace ${days} días`;
  return `hace ${Math.floor(days / 7)} sem`;
}

/** Texto de la etiqueta en la tarjeta: «📣 hace 2 días · remarketin120». */
export const remarketingBadge = (last: LastRemarketing, now = Date.now()) => `📣 ${remarketingAgo(last.at, now)} · ${last.name}`;

/** Filtros del tablero: ¿recibió remarketing en su columna actual? */
export const remarketedHere = (last?: LastRemarketing | null) => Boolean(last?.inColumn);
