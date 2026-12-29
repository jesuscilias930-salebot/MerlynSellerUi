"use client";

import { useState } from "react";
import { saleChannel, saleSource } from "../lib/sales-workspace";
import styles from "./SalesWorkspace.module.css";

export type ProductLine = { productId: number | null; product: string; category: string | null; pairs: number; revenue: number; cost: number; vatCollected: number; vatCreditable: number; vat: number; profit: number; missingLines: number };
export type SaleGroup = { saleId: number; saleDate: string | null; source: string | null; channel?: string | null; customer: string | null; lines: ProductLine[]; totals: ProductLine };
export type Breakdown = { start: string; end: string; sales?: SaleGroup[]; lines: ProductLine[]; totals: ProductLine };

const money = (value: number | string) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(value));
const pairs = (value: number) => new Intl.NumberFormat("es-MX").format(value);
const when = (value: string | null) => value ? new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Sin fecha";

function Cells({ line }: { line: ProductLine }) {
  return <>
    <td className={styles.num}>{pairs(line.pairs)}</td>
    <td className={styles.num}>{money(line.revenue)}</td>
    <td className={styles.num}>{money(line.cost)}</td>
    <td className={styles.num} title={`IVA de la venta ${money(line.vatCollected)} − IVA de compras facturadas ${money(line.vatCreditable)}`}>{money(line.vat)}</td>
    <td className={`${styles.num} ${line.profit < 0 ? styles.loss : styles.gain}`}>{money(line.profit)}</td>
  </>;
}

function ProductRow({ line }: { line: ProductLine }) {
  return <tr><th scope="row"><b>{line.product}</b>{line.category && <small>{line.category}</small>}{line.missingLines > 0 && <small className={styles.warn}>{line.missingLines} partida{line.missingLines === 1 ? "" : "s"} sin costo o precio</small>}</th><Cells line={line} /></tr>;
}

/** Lo vendido en el periodo, por venta (con sus productos y total) o sumado por producto, con inversión, IVA y ganancia. */
export function ProductBreakdownTable({ breakdown, onlyTests }: { breakdown: Breakdown; onlyTests: boolean }) {
  const sales = breakdown.sales || [];
  const [view, setView] = useState<"sale" | "product">("sale");
  const bySale = view === "sale" && sales.length > 0;
  return <section className={styles.breakdown} aria-label="Desglose de ventas">
    <div className={styles.breakdownHead}>
      <h4>{bySale ? "Desglose por venta" : "Desglose por producto"}{onlyTests ? " · pruebas" : ""}</h4>
      {sales.length > 0 && <div className={styles.viewSwitch} role="radiogroup" aria-label="Ver desglose">
        <button type="button" role="radio" aria-checked={view === "sale"} onClick={() => setView("sale")}>Por venta</button>
        <button type="button" role="radio" aria-checked={view === "product"} onClick={() => setView("product")}>Por producto</button>
      </div>}
    </div>
    {breakdown.lines.length === 0 ? <p className={styles.empty}>No se vendieron productos en este periodo.</p> : <div className={styles.tableScroll}><table>
      <thead><tr><th scope="col">{bySale ? "Venta / producto" : "Producto"}</th><th scope="col" className={styles.num}>Pares</th><th scope="col" className={styles.num}>Venta</th><th scope="col" className={styles.num}>Inversión</th><th scope="col" className={styles.num}>IVA</th><th scope="col" className={styles.num}>Ganancia</th></tr></thead>
      {bySale ? sales.map(sale => <tbody key={sale.saleId} className={styles.saleGroup}>
        <tr className={styles.saleHeader}><th scope="colgroup" colSpan={6}><b>Venta #{sale.saleId}</b><span>{sale.customer || "Sin cliente"} · {when(sale.saleDate)} · {saleSource(sale.source)} · {saleChannel(sale.channel)}</span></th></tr>
        {sale.lines.map(line => <ProductRow key={line.productId ?? line.product} line={line} />)}
        <tr className={styles.saleTotal}><th scope="row">Total venta #{sale.saleId}</th><Cells line={sale.totals} /></tr>
      </tbody>) : <tbody>{breakdown.lines.map(line => <ProductRow key={line.productId ?? line.product} line={line} />)}</tbody>}
      <tfoot><tr><th scope="row">Total del periodo{sales.length ? ` · ${sales.length} venta${sales.length === 1 ? "" : "s"}` : ""}</th><Cells line={breakdown.totals} /></tr></tfoot>
    </table></div>}
    <p className={styles.caption}>Venta: precio cobrado con IVA incluido. Inversión: costo de compra de los pares vendidos (FIFO). IVA: el IVA incluido en la venta menos el IVA de las compras facturadas de esos pares. Ganancia = venta − inversión − IVA, antes de ISR y anuncios. {onlyTests ? "Solo ventas de prueba; sin anuladas." : "Sin ventas de prueba ni anuladas."}</p>
  </section>;
}
