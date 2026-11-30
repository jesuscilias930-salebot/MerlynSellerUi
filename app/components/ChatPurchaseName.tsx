"use client";

import { useEffect, useRef, useState } from "react";
import { request } from "../lib/api";
import { purchaseIssue, purchaseResultMessage, suggestedValue, type MetaPurchaseResult } from "../lib/meta-purchase";
import type { Chat } from "../lib/types";
import { useControlBundles } from "./useControlBundles";

/** Nombre del cliente en el encabezado del chat: al tocarlo se puede avisar a Meta que compró. */
export function ChatPurchaseName({ chat, name }: { chat: Chat; name: string }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [value, setValue] = useState("");
  const [items, setItems] = useState("1");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const { bundles } = useControlBundles(open && Boolean(chat.quoteBundleId));
  const bundle = bundles.find(item => String(item.id) === String(chat.quoteBundleId || ""));
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!anchor.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const toggle = () => {
    const rect = anchor.current?.getBoundingClientRect();
    if (rect) setPosition({ top: rect.bottom + 8, left: Math.max(8, Math.min(rect.left, window.innerWidth - 300)) });
    setResult(null);
    setOpen(current => !current);
  };
  const shownValue = value || suggestedValue(bundle?.fixedPrice);
  const issue = purchaseIssue(shownValue, items);
  const submit = async () => {
    if (issue || busy) return;
    setBusy(true); setResult(null);
    try {
      const response = await request<MetaPurchaseResult>(`/conversations/${chat.id}/meta/purchase`, { method: "POST", body: JSON.stringify({ value: Number(shownValue), itemCount: Number(items), currency: "MXN" }) });
      setResult(purchaseResultMessage(response));
    } catch (error) {
      setResult({ ok: false, text: error instanceof Error ? error.message : "No se pudo avisar a Meta." });
    } finally { setBusy(false); }
  };
  return <span className="chat-purchase" ref={anchor}>
    <button type="button" className="chat-title-name chat-purchase-trigger" aria-expanded={open} title="Avisar a Meta que esta persona compró" onClick={toggle}>{name}</button>
    {open && <div className="quote-bundle-popover chat-purchase-popover" style={position} role="dialog" aria-label="Avisar a Meta que compró" onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>
      <b className="quote-bundle-title">¿{name} compró?</b>
      <small>Avísale a Meta para que tus anuncios busquen más personas como esta. No registra la venta ni descuenta inventario (para eso: Herramientas → Registrar venta).</small>
      <label>Monto (MXN)<input inputMode="decimal" value={shownValue} placeholder="1029.20" onChange={event => setValue(event.target.value)} /></label>
      {bundle && !value && <small>Precio de {bundle.name}. Súmale el envío si lo cobraste.</small>}
      <label>Piezas o paquetes<input inputMode="numeric" value={items} onChange={event => setItems(event.target.value)} /></label>
      {result && <small role="status" className={result.ok ? "chat-purchase-ok" : "chat-purchase-error"}>{result.text}</small>}
      <button type="button" className="tool-primary-button" disabled={busy || Boolean(issue)} title={issue || undefined} onClick={() => void submit()}>{busy ? "Enviando…" : "Marcar como compra en Meta"}</button>
    </div>}
  </span>;
}
