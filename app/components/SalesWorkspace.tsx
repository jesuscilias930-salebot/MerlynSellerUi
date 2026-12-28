"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { controlRequest } from "../lib/control-api";
import { salesToday, salesRange, validSalesRange, saleProductName, saleSource, manualPrice, type SalesPeriod, type SalesRange, type SaleProduct } from "../lib/sales-workspace";
import { StoreOrdersPanel } from "./StoreOrdersPanel";
import { Autocomplete } from "./Autocomplete";
import { request } from "../lib/api";
import type { AutocompleteOption } from "../lib/autocomplete";
import styles from "./SalesWorkspace.module.css";

type Sale = { id: number; testSale?: boolean; saleDate?: string; source?: string; storeOrderId?: string; subtotal: number; customer?: { name?: string; phone?: string }; saleItemDtoList?: { id: number; quantity: number; unitPriceAtSale: number | null; unitCostAtSale?: number | null; product?: SaleProduct; bundle?: { name?: string } }[] };
type Page = { content: Sale[]; totalElements: number; totalPages: number };
type Expense = { date: string; advertising: number; notes: string };
type Summary = { start: string; end: string; saleCount: number; grossIncome: number; reinvestment: number; advertising: number; taxes: number; taxBase: number; taxRate: number; profitBeforeTaxes: number; netProfit: number | null; missingCostLines: number };
type ProductLine = { productId: number | null; product: string; category: string | null; pairs: number; revenue: number; cost: number; vatCollected: number; vatCreditable: number; vat: number; profit: number; missingLines: number };
type Breakdown = { start: string; end: string; lines: ProductLine[]; totals: ProductLine };
type Tab = "list" | "register" | "ads" | "report";
const money = (value: number | string) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(value));
const dateLabel = (date: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date.slice(0, 10)}T12:00:00Z`));
const message = (error: unknown) => error instanceof Error ? error.message : "No fue posible completar la solicitud.";

function PeriodFilters({ value, onApply, children, initialPeriod = "day" }: { value: SalesRange; onApply: (range: SalesRange) => void; children?: React.ReactNode; initialPeriod?: SalesPeriod }) {
  const [period, setPeriod] = useState<SalesPeriod>(initialPeriod);
  const [draft, setDraft] = useState(value);
  return <form className={styles.filters} onSubmit={event => { event.preventDefault(); if (validSalesRange(draft)) onApply(draft); }}>
    <label>Periodo<select value={period} onChange={event => { const next = event.target.value as SalesPeriod; setPeriod(next); if (next !== "custom") setDraft(salesRange(next, draft.start)); }}><option value="day">Día</option><option value="week">Semana (lunes a domingo)</option><option value="year">Año</option><option value="custom">Fecha personalizada</option></select></label>
    {period !== "custom" ? <label>{period === "year" ? "Elige una fecha del año" : period === "week" ? "Elige una fecha de la semana" : "Fecha"}<input type="date" required value={draft.start} onChange={e => { if (e.target.value) setDraft(salesRange(period, e.target.value)); }} /></label> : <><label>Desde<input type="date" value={draft.start} required onChange={e => setDraft({ ...draft, start: e.target.value })} /></label><label>Hasta<input type="date" value={draft.end} min={draft.start} required onChange={e => setDraft({ ...draft, end: e.target.value })} /></label></>}
    {children}<button type="submit" disabled={!validSalesRange(draft)}>Consultar</button>
  </form>;
}

export function SalesWorkspace() {
  const [tab, setTab] = useState<Tab>("list");
  const [listDate, setListDate] = useState(salesToday());
  return <section className={styles.workspace}>
    <header><p className={styles.kicker}>CONTROL SOCKS</p><h2>Ventas y resultados</h2><p>Consulta tus ventas, registra operaciones y lleva el control de tus gastos.</p></header>
    <div className={styles.tabs} role="tablist" aria-label="Ventas">
      {([["list", "Ventas"], ["register", "Registrar venta"], ["ads", "Anuncios"], ["report", "Reporte"]] as const).map(([id, label]) => <button key={id} id={`sales-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={`sales-panel-${id}`} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    <div role="tabpanel" id={`sales-panel-${tab}`} aria-labelledby={`sales-tab-${tab}`}>
      {tab === "list" && <SalesList initialDate={listDate} />}
      {tab === "register" && <RegisterSale onRegistered={date => { setListDate(date); setTab("list"); }} />}
      {tab === "ads" && <AdvertisingPanel />}
      {tab === "report" && <SalesReport />}
    </div>
  </section>;
}

function SalesList({ initialDate }: { initialDate: string }) {
  const [range, setRange] = useState(salesRange("day", initialDate));
  const [sourceDraft, setSourceDraft] = useState(""); const [searchDraft, setSearchDraft] = useState("");
  const [filters, setFilters] = useState({ source: "", search: "" });
  const [page, setPage] = useState(0); const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Page | null>(null); const [busy, setBusy] = useState(true); const [error, setError] = useState("");
  const [showOrders, setShowOrders] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) { setBusy(true); setError(""); setData(null); } });
    const params = new URLSearchParams({ ...range, page: String(page), size: "20" });
    if (filters.source) params.set("source", filters.source); if (filters.search) params.set("search", filters.search);
    controlRequest<Page>(`/sales?${params}`, { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setData(result); }).catch(err => { if (!controller.signal.aborted) setError(message(err)); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [range, page, filters, revision]);
  return <div className={styles.section}>
    <div className={styles.heading}><div><h3>Historial de ventas</h3><p>Incluye ventas confirmadas desde chats y pedidos pagados de la tienda. Los pedidos pendientes y pagos de prueba no cuentan como ventas.</p></div><button type="button" disabled={busy} onClick={() => setRevision(r => r + 1)}>Actualizar</button></div>
    <PeriodFilters value={range} onApply={next => { setRange(next); setFilters({ source: sourceDraft, search: searchDraft.trim() }); setPage(0); }}>
      <label>Origen<select value={sourceDraft} onChange={e => setSourceDraft(e.target.value)}><option value="">Todos los orígenes</option><option value="CHAT">Chat</option><option value="MANUAL">Manual</option><option value="STORE">Tienda</option></select></label>
      <label>Cliente, teléfono o folio<input value={searchDraft} maxLength={120} placeholder="Nombre, teléfono o MS-…" onChange={e => setSearchDraft(e.target.value)} /></label>
    </PeriodFilters>
    <p className={styles.caption}>{dateLabel(range.start)} — {dateLabel(range.end)} · {data ? `${data.totalElements} ventas` : "Consultando…"}</p>
    {busy && <p role="status">Cargando ventas…</p>}{error && <p role="alert" className={styles.error}>{error}</p>}
    {data && data.content.length === 0 && <p className={styles.empty}>No hay ventas registradas con estos filtros.</p>}
    <div className={styles.sales}>{data?.content.map(sale => <details key={sale.id} className={styles.sale}>
      <summary><span><strong>Venta #{sale.id} · {sale.customer?.name || "Sin cliente"}{sale.testSale && <em className={styles.testBadge}>Prueba</em>}</strong><small>{sale.saleDate ? dateLabel(sale.saleDate) : "Fecha no registrada"} · {saleSource(sale.source)}{sale.testSale ? " · No afectó inventario ni reportes" : ""}</small></span><strong>{money(sale.subtotal)}</strong><span className={styles.view}>Ver detalle</span></summary>
      <div className={styles.ticket}>{sale.customer?.phone && <p>{sale.customer.phone}</p>}{sale.storeOrderId&&<p>Pedido MS-{sale.storeOrderId} · Registrado sin descontar inventario otra vez.</p>}{sale.saleItemDtoList?.map(item => <div key={item.id} className={styles.line}><span><strong>{saleProductName(item.product)}</strong>{item.bundle?.name && <small>Paquete: {item.bundle.name}</small>}<small>{item.quantity} unidades{item.unitPriceAtSale==null?" · Precio unitario histórico no disponible":` × ${money(item.unitPriceAtSale)}`}</small></span><b>{item.unitPriceAtSale==null?"—":money(item.quantity * Number(item.unitPriceAtSale))}</b></div>)}{sale.storeOrderId&&(!sale.saleItemDtoList?.length||sale.saleItemDtoList.some(item=>item.unitCostAtSale==null))&&<p role="status">El total cobrado está incluido en el reporte. Falta conciliar costos históricos; no se inventan costos ni ganancias para este pedido.</p>}<div className={styles.total}><strong>Total mercancía</strong><strong>{money(sale.subtotal)}</strong></div></div>
    </details>)}</div>
    <div className={styles.pagination}><button type="button" disabled={busy || page === 0} onClick={() => setPage(p => p - 1)}>Anterior</button><span>Página {page + 1} de {Math.max(1, data?.totalPages || 1)}</span><button type="button" disabled={busy || !data || page + 1 >= data.totalPages} onClick={() => setPage(p => p + 1)}>Siguiente</button></div>
    <div className={styles.orders}><button type="button" aria-expanded={showOrders} onClick={() => setShowOrders(!showOrders)}>{showOrders ? "Ocultar" : "Ver"} pedidos del ecommerce</button>{showOrders && <StoreOrdersPanel />}</div>
  </div>;
}

function RegisterSale({ onRegistered }: { onRegistered: (date: string) => void }) {
  type Product = SaleProduct & { id: number; currentStock: number; size?: string | null };
  type Bundle = { id: number; name: string; items?: { assorted?: boolean }[] };
  type Line = { key: number; kind: "product" | "bundle"; itemId: string; quantity: string; price: string };
  const [catalog, setCatalog] = useState<{ customers: { id: number; name: string; phone?: string | null }[]; products: Product[]; bundles: Bundle[] } | null>(null);
  const [lines, setLines] = useState<Line[]>([{ key: 0, kind: "product", itemId: "", quantity: "", price: "" }]);
  const [customer, setCustomer] = useState(""); const [date, setDate] = useState(salesToday());
  const [error, setError] = useState(""); const [saving, setSaving] = useState(false); const [saved, setSaved] = useState<Sale | null>(null);
  const [revision, setRevision] = useState(0);
  const [isTest, setIsTest] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) setError(""); });
    Promise.all([controlRequest<{ id: number; name: string; phone?: string | null }[]>("/customers", { signal: controller.signal }), controlRequest<Product[]>("/products/all", { signal: controller.signal }), controlRequest<Bundle[]>("/bundles", { signal: controller.signal })]).then(([customers, products, bundles]) => { if (!controller.signal.aborted) setCatalog({ customers, products, bundles }); }).catch(err => { if (!controller.signal.aborted) setError(message(err)); });
    return () => controller.abort();
  }, [revision]);
  // Color desde MerlynSeller (opcional) para buscar y mostrar «producto · color · talla».
  const [colors, setColors] = useState<Map<number, string>>(() => new Map());
  useEffect(() => {
    let active = true;
    request<{ productId: number; color?: string | null }[]>("/product-details")
      .then(rows => { if (active) setColors(new Map((Array.isArray(rows) ? rows : []).filter(row => row?.color).map(row => [row.productId, row.color as string]))); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  const productOptions = useMemo<AutocompleteOption[]>(() => (catalog?.products || []).map(product => ({
    value: String(product.id),
    label: [saleProductName(product), colors.get(product.id), product.size && `Talla ${product.size}`].filter(Boolean).join(" · "),
    detail: `${product.currentStock} disponibles · #${product.id}`,
    keywords: String(product.id),
  })), [catalog, colors]);
  const customerOptions = useMemo<AutocompleteOption[]>(() => [...(catalog?.customers || [])].sort((a, b) => a.name.localeCompare(b.name, "es")).map(c => ({
    value: String(c.id), label: c.name, detail: c.phone ? `☎ ${c.phone}` : "Sin teléfono", keywords: `${c.phone || ""} ${(c.phone || "").replace(/\D/g, "")}`,
  })), [catalog]);
  const bundleOptions = useMemo<AutocompleteOption[]>(() => (catalog?.bundles || []).filter(b => !b.items?.some(i => i.assorted)).map(bundle => ({ value: String(bundle.id), label: bundle.name, detail: `Paquete #${bundle.id}` })), [catalog]);
  const update = (key: number, change: Partial<Line>) => setLines(current => current.map(line => line.key === key ? { ...line, ...change } : line));
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (saving || saved) return;
    if (lines.some(line => !line.itemId || !Number.isSafeInteger(Number(line.quantity)) || Number(line.quantity) < 1)) return setError("Selecciona los artículos y cantidades enteras mayores a cero.");
    if (lines.some(line => manualPrice(line.price) === undefined)) return setError("Escribe el precio como un monto, por ejemplo 8.50, o déjalo vacío para usar el precio configurado.");
    setSaving(true); setError("");
    // Precio vacío: Control aplica el precio configurado (escala o precio asignado de la caja).
    const priced = (line: Line) => { const price = manualPrice(line.price); return price == null ? {} : { unitPrice: price }; };
    try {
      const sale = await controlRequest<Sale>("/sales", { method: "POST", body: JSON.stringify({ ...(customer ? { customerId: Number(customer) } : {}), ...(isTest ? { test: true } : {}), saleDate: date, productsSold: lines.filter(l => l.kind === "product").map(l => ({ productId: Number(l.itemId), quantity: Number(l.quantity), ...priced(l) })), bundlesSold: lines.filter(l => l.kind === "bundle").map(l => ({ bundleId: Number(l.itemId), quantity: Number(l.quantity), ...priced(l) })) }) });
      setSaved(sale);
    } catch (err) { setError(message(err)); } finally { setSaving(false); }
  };
  if (saved) return <div className={styles.section} role="status"><h3>{saved.testSale ? "Venta de prueba" : "Venta"} #{saved.id} registrada</h3><p>{saved.testSale ? "No se tocó el inventario y no cuenta en reportes." : "Inventario actualizado."} Total mercancía: <strong>{money(saved.subtotal)}</strong></p><button type="button" onClick={() => onRegistered(date)}>Ver ventas</button></div>;
  return <form className={styles.section} onSubmit={save}><h3>Registrar venta manual</h3><p>Registra únicamente ventas confirmadas. Al guardar se descuentan las existencias y se aplican tus reglas de precio.</p>
    {error && <p className={styles.error} role="alert">{error} {!catalog && <button type="button" onClick={() => setRevision(r => r + 1)}>Reintentar carga</button>}</p>}
    {!catalog ? <p>Cargando clientes y catálogo…</p> : <><div className={styles.filters}><label><span>Cliente <small className={styles.optional}>(opcional)</small></span><Autocomplete disabled={saving} ariaLabel="Cliente" value={customer} onChange={setCustomer} options={customerOptions} placeholder="Escribe nombre o teléfono…" emptyText="Ningún cliente coincide" /></label><label>Fecha de venta<input type="date" required max={salesToday()} value={date} disabled={saving} onChange={e => setDate(e.target.value)} /></label></div>
      <div className={styles.manualLines}>{lines.map((line, index) => <div className={styles.manualLine} key={line.key}><label>Artículo {index + 1}<select disabled={saving} value={line.kind} onChange={e => update(line.key, { kind: e.target.value as Line["kind"], itemId: "" })}><option value="product">Producto individual</option><option value="bundle">Paquete</option></select></label><label>{line.kind === "bundle" ? "Paquete" : "Producto"}<Autocomplete required disabled={saving} ariaLabel={`${line.kind === "bundle" ? "Paquete" : "Producto"} del artículo ${index + 1}`} value={line.itemId} onChange={itemId => update(line.key, { itemId })} options={line.kind === "product" ? productOptions : bundleOptions} placeholder={line.kind === "product" ? "Escribe nombre, color o talla…" : "Escribe el nombre del paquete…"} emptyText={line.kind === "product" ? "Ningún producto coincide" : "Ningún paquete coincide"} /></label><label>{line.kind === "bundle" ? "Cajas" : "Unidades / pares"}<input type="number" required min="1" step="1" inputMode="numeric" disabled={saving} value={line.quantity} onChange={e => update(line.key, { quantity: e.target.value })} /></label><label><span>{line.kind === "bundle" ? "Precio por caja" : "Precio por par"} <small className={styles.optional}>(opcional)</small></span><input type="text" inputMode="decimal" maxLength={14} disabled={saving} value={line.price} placeholder="Precio configurado" aria-invalid={manualPrice(line.price) === undefined} onChange={e => update(line.key, { price: e.target.value })} /></label><button type="button" disabled={saving || lines.length === 1} onClick={() => setLines(current => current.filter(l => l.key !== line.key))} aria-label={`Quitar artículo ${index + 1}`}>Quitar</button></div>)}</div>
      <button className={styles.secondary} type="button" disabled={saving} onClick={() => setLines(current => [...current, { key: Math.max(...current.map(l => l.key)) + 1, kind: "product", itemId: "", quantity: "", price: "" }])}>＋ Agregar artículo</button><p className={styles.caption}>Los paquetes con surtido se confirman desde Pedidos de E-commerce para asignar sus variantes. Cantidades de calcetines en pares, no en tripares. Si dejas el precio vacío se usa el precio configurado; si lo escribes, se cobra ese precio en lugar del configurado.</p><label className={styles.testToggle}><input type="checkbox" checked={isTest} disabled={saving} onChange={e => setIsTest(e.target.checked)} /><span><b>Es prueba</b><small>Registra la venta sin descontar inventario. No cuenta en reportes ni en el dinero del negocio.</small></span></label><button type="submit" disabled={saving}>{saving ? "Registrando…" : isTest ? "Registrar venta de prueba" : "Confirmar y registrar venta"}</button></>}
  </form>;
}

function AdvertisingPanel() {
  const [range, setRange] = useState(salesRange("week")); const [data, setData] = useState<Expense[] | null>(null);
  const [date, setDate] = useState(salesToday()); const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) { setData(null); setError(""); } });
    controlRequest<Expense[]>(`/sales/expenses?${new URLSearchParams(range)}`, { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setData(result); }).catch(err => { if (!controller.signal.aborted) setError(message(err)); });
    return () => controller.abort();
  }, [range, revision]);
  return <div className={styles.section}><h3>Gasto diario en anuncios</h3><p>Captura el total gastado ese día en MXN. Editar un día reemplaza su importe; no lo duplica.</p><DailyExpenseForm key={`${date}-${revision}`} date={date} onDate={setDate} onSaved={() => setRevision(r => r + 1)} />
    <h3>Historial de anuncios</h3><PeriodFilters value={range} onApply={setRange} initialPeriod="week" />{error && <p role="alert" className={styles.error}>{error}<button type="button" onClick={() => setRevision(r => r + 1)}>Reintentar</button></p>}
    {!data && !error && <p role="status">Cargando gastos…</p>}{data?.length === 0 && <p>No hay gastos capturados en este periodo.</p>}
    {data && <><div className={styles.total}><strong>Total registrado</strong><strong>{money(data.reduce((sum, entry) => sum + Number(entry.advertising), 0))}</strong></div><div className={styles.expenses}>{data.map(entry => <div key={entry.date}><span><strong>{dateLabel(entry.date)}</strong><small>{entry.notes}</small></span><strong>{money(entry.advertising)}</strong><button type="button" onClick={() => setDate(entry.date)}>Editar</button></div>)}</div></>}
  </div>;
}

function DailyExpenseForm({ date, onDate, onSaved }: { date: string; onDate: (date: string) => void; onSaved: () => void }) {
  const [amount, setAmount] = useState(""); const [notes, setNotes] = useState(""); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) { setLoading(true); setError(""); } });
    controlRequest<Expense[]>(`/sales/expenses?start=${date}&end=${date}`, { signal: controller.signal }).then(rows => { if (!controller.signal.aborted) { const entry = rows[0]; setAmount(entry?.advertising == null ? "" : String(entry.advertising)); setNotes(entry?.notes || ""); } }).catch(err => { if (!controller.signal.aborted) setError(message(err)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [date, revision]);
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (saving || loading || error) return;
    setSaving(true); setNotice("");
    try { await controlRequest<Expense>(`/sales/expenses/${date}`, { method: "PUT", body: JSON.stringify({ advertising: Number(amount), notes }) }); setNotice("Importe guardado."); onSaved(); }
    catch (err) { setError(message(err)); } finally { setSaving(false); }
  };
  return <form className={styles.expenseForm} onSubmit={save}><div className={styles.filters}><label>Fecha<input type="date" required value={date} max={salesToday()} disabled={saving} onChange={e => { if (e.target.value) onDate(e.target.value); }} /></label><label>Gasto en anuncios (MXN)<input type="number" step="0.01" min="0" max="999999999999.99" required inputMode="decimal" placeholder="0.00" value={amount} disabled={loading || saving} onChange={e => setAmount(e.target.value)} /></label><label>Notas (opcional)<input maxLength={500} value={notes} disabled={loading || saving} placeholder="Meta, Google u otra campaña" onChange={e => setNotes(e.target.value)} /></label><button type="submit" disabled={loading || saving || Boolean(error)}>{loading ? "Cargando…" : saving ? "Guardando…" : "Guardar importe"}</button></div>{error && <p role="alert" className={styles.error}>{error} <button type="button" onClick={() => setRevision(r => r + 1)}>Reintentar</button></p>}{notice && <p role="status">{notice}</p>}</form>;
}

function SalesReport() {
  const [range, setRange] = useState(salesRange("day")); const [data, setData] = useState<Summary | null>(null);
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [revision, setRevision] = useState(0); const [error, setError] = useState("");
  const [onlyTests, setOnlyTests] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) { setData(null); setBreakdown(null); setError(""); } });
    const query = new URLSearchParams({ ...range, ...(onlyTests ? { test: "true" } : {}) });
    Promise.all([
      controlRequest<Summary>(`/sales/report?${query}`, { signal: controller.signal }),
      controlRequest<Breakdown>(`/sales/report/products?${query}`, { signal: controller.signal }),
    ]).then(([result, products]) => { if (!controller.signal.aborted) { setData(result); setBreakdown(products); } }).catch(err => { if (!controller.signal.aborted) setError(message(err)); });
    return () => controller.abort();
  }, [range, revision, onlyTests]);
  return <div className={styles.section}><h3>Reporte de resultados</h3><p>Ingreso bruto − costo de mercancía vendida − anuncios − impuestos estimados = ganancia neta estimada.</p><PeriodFilters value={range} onApply={setRange} />
    <label className={styles.testToggle}><input type="checkbox" checked={onlyTests} onChange={e => setOnlyTests(e.target.checked)} /><span><b>Prueba</b><small>Muestra solo las ventas registradas como prueba. Sin marcar, el reporte solo cuenta ventas reales.</small></span></label>
    {onlyTests && <p role="status" className={styles.testNotice}>Estás viendo solo ventas de prueba: no afectaron el inventario y no cuentan en tus resultados reales. Los anuncios no aplican.</p>}
    {error && <p role="alert" className={styles.error}>{error} <button type="button" onClick={() => setRevision(r => r + 1)}>Reintentar</button></p>}{!data && !error && <p role="status">Calculando el periodo completo…</p>}
    {data && <><p className={styles.caption}>{dateLabel(data.start)} — {dateLabel(data.end)} · {data.saleCount} {onlyTests ? "ventas de prueba" : "ventas registradas"}</p><div className={styles.metrics}>
      {[["Ingreso bruto", data.grossIncome, "Importe de mercancía de ventas registradas"], ["Reinversión", data.reinvestment, "Costo histórico de las unidades vendidas"], ["Anuncios", data.advertising, "Gasto diario capturado"], ["Impuestos estimados", data.taxes, `ISR ${(Number(data.taxRate) * 100).toFixed(0)} % sobre ${money(data.taxBase)} sin IVA`]].map(([title, value, hint]) => <article key={String(title)}><span>{title}</span><strong>{money(Number(value))}</strong><small>{hint}</small></article>)}
      <article className={styles.net}><span>Ganancia neta estimada</span><strong>{data.netProfit == null ? "Pendiente" : money(data.netProfit)}</strong><small>{data.netProfit == null ? "Completa los costos faltantes para obtenerla" : "Resultado bajo la fórmula indicada"}</small></article>
    </div><div className={styles.result}><span>Resultado antes de impuestos estimados</span><strong>{money(data.profitBeforeTaxes)}</strong></div>
      {data.missingCostLines > 0 && <p role="alert" className={styles.error}>Hay {data.missingCostLines} partidas sin costo histórico. La reinversión mostrada es parcial; no se calcula ganancia neta.</p>}
      {breakdown && <ProductBreakdownTable breakdown={breakdown} onlyTests={onlyTests} />}
      <p className={styles.caption}>Incluye pedidos pagados de ecommerce, por fecha de pago, sin duplicar ventas ni descontar stock otra vez. Excluye pruebas, cotizaciones y pedidos pendientes. Los pedidos anteriores requieren conciliación antes de incorporarse; si faltan costos, la ganancia queda pendiente. Ingresos de mercancía sin sumar envío ni añadir IVA otra vez. Una solicitud de reembolso no equivale a dinero devuelto. Estimación operativa: no calcula el IVA neto a pagar, comisiones de cobro ni otros gastos. No constituye una declaración fiscal.</p></>}
  </div>;
}

/** Lo vendido por producto en el periodo, con su inversión, IVA y ganancia. */
function ProductBreakdownTable({ breakdown, onlyTests }: { breakdown: Breakdown; onlyTests: boolean }) {
  const pairs = (value: number) => new Intl.NumberFormat("es-MX").format(value);
  const cells = (line: ProductLine) => <>
    <td className={styles.num}>{pairs(line.pairs)}</td>
    <td className={styles.num}>{money(line.revenue)}</td>
    <td className={styles.num}>{money(line.cost)}</td>
    <td className={styles.num} title={`IVA de la venta ${money(line.vatCollected)} − IVA de compras facturadas ${money(line.vatCreditable)}`}>{money(line.vat)}</td>
    <td className={`${styles.num} ${line.profit < 0 ? styles.loss : styles.gain}`}>{money(line.profit)}</td>
  </>;
  return <section className={styles.breakdown} aria-label="Desglose por producto">
    <h4>Desglose por producto{onlyTests ? " · pruebas" : ""}</h4>
    {breakdown.lines.length === 0 ? <p className={styles.empty}>No se vendieron productos en este periodo.</p> : <div className={styles.tableScroll}><table>
      <thead><tr><th scope="col">Producto</th><th scope="col" className={styles.num}>Pares</th><th scope="col" className={styles.num}>Venta</th><th scope="col" className={styles.num}>Inversión</th><th scope="col" className={styles.num}>IVA</th><th scope="col" className={styles.num}>Ganancia</th></tr></thead>
      <tbody>{breakdown.lines.map(line => <tr key={line.productId ?? line.product}><th scope="row"><b>{line.product}</b>{line.category && <small>{line.category}</small>}{line.missingLines > 0 && <small className={styles.warn}>{line.missingLines} partida{line.missingLines === 1 ? "" : "s"} sin costo o precio</small>}</th>{cells(line)}</tr>)}</tbody>
      <tfoot><tr><th scope="row">Total</th>{cells(breakdown.totals)}</tr></tfoot>
    </table></div>}
    <p className={styles.caption}>Venta: precio cobrado con IVA incluido. Inversión: costo de compra de los pares vendidos (FIFO). IVA: el IVA incluido en la venta menos el IVA de las compras facturadas de esos pares. Ganancia = venta − inversión − IVA, antes de ISR y anuncios. {onlyTests ? "Solo ventas de prueba; sin anuladas." : "Sin ventas de prueba ni anuladas."}</p>
  </section>;
}
