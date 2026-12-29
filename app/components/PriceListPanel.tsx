"use client";

import { useEffect, useMemo, useState } from "react";
import { controlRequest } from "../lib/control-api";
import { buildPriceList, filterPriceList, profitOf, type PriceListProduct, type PriceListRule } from "../lib/price-list";

const money = (value: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(value);
const pairs = (value: number) => new Intl.NumberFormat("es-MX").format(value);

function PriceCell({ price, cost, tripar }: { price: number | undefined | null; cost: number | null; tripar?: boolean }) {
  if (price == null) return <td className="num price-list-none">—</td>;
  const profit = profitOf(price, cost);
  return <td className="num">
    <b>{money(price)}</b>
    {tripar && <small>Tripar {money(price * 3)}</small>}
    {profit && <small className={profit.gross < 0 ? "price-list-loss" : "price-list-gain"}>Gan. {money(profit.gross)} · sin IVA {money(profit.net)}</small>}
  </td>;
}

/** Tabla de consulta: menudeo y escalas de mayoreo por par, con la ganancia de cada precio. Solo lectura. */
export function PriceListPanel({ products }: { products: PriceListProduct[] }) {
  const [groups, setGroups] = useState<Record<string, PriceListRule[]>>({});
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  const refresh = async () => {
    setLoading(true); setNotice("");
    try {
      const [rules, batchCosts] = await Promise.all([
        controlRequest<Record<string, PriceListRule[]>>("/price-rule"),
        controlRequest<Record<string, number>>("/price-rule/costs").catch(() => ({} as Record<string, number>)),
      ]);
      setGroups(rules || {}); setCosts(batchCosts || {});
    }
    catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible cargar los precios."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void Promise.resolve().then(refresh); }, []);

  const list = useMemo(() => buildPriceList(products, groups, costs), [products, groups, costs]);
  const rows = useMemo(() => filterPriceList(list.rows, query), [list.rows, query]);
  const categories = useMemo(() => [...new Set(rows.map(row => row.category))], [rows]);
  const span = list.columns.length + 4;

  return <section className="price-list" aria-label="Tabla de precios">
    <header className="price-rules-header">
      <div><p>PRECIOS</p><h2>Tabla de precios</h2><span>Precio por par con IVA incluido, de menudeo a mayoreo, con la ganancia de cada precio.</span></div>
      <button type="button" className="plain-button" onClick={() => void refresh()} disabled={loading}>{loading ? "Actualizando…" : "↻ Actualizar"}</button>
    </header>
    <label className="price-list-search">
      <span>Buscar</span>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Producto, género o categoría" />
    </label>
    {notice && <p className="price-rule-error" role="alert">{notice}</p>}
    {!loading && !notice && !rows.length && <p className="price-list-empty">{query ? "Ningún producto coincide con la búsqueda." : "Aún no hay productos con precios."}</p>}
    {rows.length > 0 && <div className="price-list-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Producto</th>
            <th scope="col" className="num">Costo</th>
            <th scope="col" className="num"><small>Público</small>Menudeo</th>
            {list.columns.map(column => <th scope="col" key={column.key} className="num">{column.name && <small>{column.name}</small>}{column.label} pares</th>)}
            <th scope="col" className="num">Existencias</th>
          </tr>
        </thead>
        {categories.map(category => <tbody key={category}>
          <tr className="price-list-category"><th scope="colgroup" colSpan={span}>{category}</th></tr>
          {rows.filter(row => row.category === category).map(row => <tr key={row.key}>
            <th scope="row">
              <b>{row.label}</b>
              {row.variants.length > 0 && <small>{row.variants.join(" · ")}{row.variants.length > 1 ? " — se suman para la escala" : ""}</small>}
              {row.tripar && <small>Se vende por tripar (3 pares)</small>}
            </th>
            <td className="num">{row.cost == null ? <span className="price-list-none">Sin costo</span> : money(row.cost)}</td>
            <PriceCell price={row.retail} cost={row.cost} tripar={row.tripar} />
            {row.missing
              ? <td colSpan={list.columns.length || 1} className="price-list-missing">Sin escalas de precio</td>
              : list.columns.map(column => <PriceCell key={column.key} price={row.prices[column.key]} cost={row.cost} />)}
            <td className={`num${row.stock ? "" : " price-list-out"}`}>{row.stock ? pairs(row.stock) : "Agotado"}</td>
          </tr>)}
        </tbody>)}
      </table>
    </div>}
    <p className="price-list-note">Ganancia = precio − costo. Sin IVA = (precio − costo) ÷ 1.16. Costo: lo que costó por par el lote que se vende primero (IVA incluido). Dato interno: no se muestra a clientes.</p>
  </section>;
}
