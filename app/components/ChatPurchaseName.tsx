"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { request } from "../lib/api";
import { purchaseIssue, purchaseResultMessage, suggestedValue, type MetaPurchaseResult } from "../lib/meta-purchase";
import type { Chat } from "../lib/types";
import { useControlBundles } from "./useControlBundles";

const WIDTH = 320;

/** Nombre del cliente en el encabezado del chat: al tocarlo se puede avisar a Meta que compró. */
export function ChatPurchaseName({ chat, name }: { chat: Chat; name: string }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const [value, setValue] = useState("");
  const [items, setItems] = useState("1");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const { bundles } = useControlBundles(open && Boolean(chat.quoteBundleId));
  const bundle = bundles.find(item => String(item.id) === String(chat.quoteBundleId || ""));
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!anchor.current?.contains(target) && !card.current?.contains(target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", escape); };
  }, [open]);
  const toggle = () => {
    const rect = anchor.current?.getBoundingClientRect();
    if (rect) setPosition({ top: rect.bottom + 10, left: Math.max(12, Math.min(rect.left, window.innerWidth - WIDTH - 12)) });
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
  const popover = open ? <div ref={card} className="purchase-card" style={{ top: position.top, left: position.left, width: WIDTH }} role="dialog" aria-label={`Marcar compra de ${name} en Meta`}>
    <header className="purchase-card-header">
      <span className="purchase-card-icon" aria-hidden="true">🛍️</span>
      <div><b>Marcar compra en Meta</b><small>{name}{chat.quoteBundleName ? ` · ${chat.quoteBundleName}` : ""}</small></div>
      <button type="button" className="purchase-card-close" aria-label="Cerrar" onClick={() => setOpen(false)}>×</button>
    </header>
    <p className="purchase-card-lead">Meta usará esta compra para que tus anuncios encuentren más clientes como esta persona.</p>
    <div className="purchase-card-fields">
      <label className="purchase-card-field purchase-card-amount">Monto
        <span className="purchase-card-money"><span aria-hidden="true">$</span><input inputMode="decimal" value={shownValue} placeholder="1029.20" onChange={event => setValue(event.target.value)} /><em>MXN</em></span>
      </label>
      <label className="purchase-card-field purchase-card-items">Piezas
        <input inputMode="numeric" value={items} onChange={event => setItems(event.target.value)} />
      </label>
    </div>
    {bundle && !value && <small className="purchase-card-hint">Precio de {bundle.name}. Súmale el envío si lo cobraste.</small>}
    {result && <p role="status" className={`purchase-card-result ${result.ok ? "ok" : "error"}`}>{result.text}</p>}
    <button type="button" className="purchase-card-submit" disabled={busy || Boolean(issue)} title={issue || undefined} onClick={() => void submit()}>{busy ? "Enviando…" : "Enviar compra a Meta"}</button>
    <small className="purchase-card-note">No registra la venta ni descuenta inventario (para eso: Herramientas → Registrar venta).</small>
  </div> : null;
  return <span className="chat-purchase">
    <button ref={anchor} type="button" className="chat-title-name chat-purchase-trigger" aria-expanded={open} title="Marcar compra en Meta" onClick={toggle}>{name}</button>
    {popover && typeof document !== "undefined" ? createPortal(popover, document.body) : null}
  </span>;
}
