"use client";

import { useEffect, useState } from "react";
import { controlRequest } from "../lib/control-api";
import { ProductBreakdownTable, type Breakdown } from "./ProductBreakdownTable";
import styles from "./SalesWorkspace.module.css";

const localDate = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = () => localDate(new Date());
const monthStart = () => { const now = new Date(); return localDate(new Date(now.getFullYear(), now.getMonth(), 1)); };

/** Control de ventas → Reportes: utilidad por producto con inversión, IVA y ganancia; reales o solo pruebas. */
export function ProfitReport() {
  const [draft, setDraft] = useState({ start: monthStart(), end: today() });
  const [range, setRange] = useState(draft);
  const [onlyTests, setOnlyTests] = useState(false);
  const [data, setData] = useState<Breakdown | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) { setData(null); setError(""); } });
    const query = new URLSearchParams({ ...range, ...(onlyTests ? { test: "true" } : {}) });
    controlRequest<Breakdown>(`/sales/report/products?${query}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "No fue posible cargar el reporte."); });
    return () => controller.abort();
  }, [range, onlyTests, revision]);
  const valid = Boolean(draft.start && draft.end && draft.start <= draft.end && draft.end <= today());
  return <section className={`${styles.workspace} ${styles.section}`} aria-label="Utilidad por producto">
    <h3>Utilidad por producto</h3>
    <form className={styles.filters} onSubmit={event => { event.preventDefault(); if (valid) setRange(draft); }}>
      <label>Inicio<input type="date" required value={draft.start} max={today()} onChange={e => setDraft(d => ({ ...d, start: e.target.value }))} /></label>
      <label>Fin<input type="date" required value={draft.end} max={today()} onChange={e => setDraft(d => ({ ...d, end: e.target.value }))} /></label>
      <button type="submit" disabled={!valid}>Consultar</button>
    </form>
    <label className={styles.testToggle}><input type="checkbox" checked={onlyTests} onChange={e => setOnlyTests(e.target.checked)} /><span><b>Datos de prueba</b><small>Muestra solo las ventas registradas como prueba. Sin marcar, solo cuenta ventas reales.</small></span></label>
    {onlyTests && <p role="status" className={styles.testNotice}>Estás viendo solo ventas de prueba: no afectaron el inventario y no cuentan en tus resultados reales.</p>}
    {error && <p role="alert" className={styles.error}>{error} <button type="button" onClick={() => setRevision(r => r + 1)}>Reintentar</button></p>}
    {!data && !error && <p role="status">Calculando…</p>}
    {data && <ProductBreakdownTable breakdown={data} onlyTests={onlyTests} />}
  </section>;
}
