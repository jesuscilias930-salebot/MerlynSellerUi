"use client";

import styles from "./SalesWorkspace.module.css";

export type ProductLine = { productId: number | null; product: string; category: string | null; pairs: number; revenue: number; cost: number; vatCollected: number; vatCreditable: number; vat: number; profit: number; missingLines: number };
export type Breakdown = { start: string; end: string; lines: ProductLine[]; totals: ProductLine };

const money = (value: number | string) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(value));

/** Lo vendido por producto en el periodo, con su inversión, IVA y ganancia. */
export function ProductBreakdownTable({ breakdown, onlyTests }: { breakdown: Breakdown; onlyTests: boolean }) {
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
