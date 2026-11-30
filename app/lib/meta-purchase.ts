/** Resultado de POST /conversations/:id/meta/purchase. */
export type MetaPurchaseResult = { sent?: boolean; skipped?: boolean; duplicate?: boolean; reason?: string; error?: string; channel?: string };

/** Mensaje para la persona según lo que respondió el servidor. */
export function purchaseResultMessage(result: MetaPurchaseResult): { ok: boolean; text: string } {
  if (result.sent) return { ok: true, text: "✓ Meta recibió la compra de esta persona." };
  if (result.duplicate) return { ok: true, text: "Ya se había reportado una compra de este chat hoy; no se mandó otra." };
  if (result.reason === "not_attributed_to_ctwa") return { ok: false, text: "Este chat de WhatsApp no llegó desde un anuncio: Meta no puede atribuirle la compra." };
  if (result.reason === "configuration") return { ok: false, text: "Falta configurar la conexión con Meta en el servidor (variables META_CAPI_…)." };
  return { ok: false, text: result.error || "Meta no aceptó la compra. Intenta de nuevo." };
}

/** Monto sugerido: el precio del paquete del chat, si lo tiene. */
export function suggestedValue(price: unknown): string {
  const value = Number(price);
  return Number.isFinite(value) && value > 0 ? String(Number(value.toFixed(2))) : "";
}

/** Valida monto y piezas antes de enviar. */
export function purchaseIssue(value: string, items: string): string {
  const amount = Number(value);
  if (!value.trim() || !Number.isFinite(amount) || amount <= 0) return "Escribe el monto de la compra.";
  const count = Number(items);
  if (!Number.isInteger(count) || count <= 0) return "Escribe cuántas piezas o paquetes compró.";
  return "";
}
