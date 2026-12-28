"use client";

import { useEffect, useMemo, useState } from "react";
import { controlRequest } from "../lib/control-api";
import { buildPriceList, filterPriceList, type PriceListProduct, type PriceListRule } from "../lib/price-list";

const money = (value: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(value);
const pairs = (value: number) => new Intl.NumberFormat("es-MX").format(value);

/** Tabla de consulta: precio por par según la cantidad. Solo lectura; las escalas se editan en «Escalas de precio». */
export function PriceListPanel({ products }: { products: PriceListProduct[] }) {
  const [groups, setGroups] = useState<Record<string, PriceListRule[]>>({});
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  const refresh = async () => {
    setLoading(true); setNotice("");
    try { setGroups((await controlRequest<Record<string, PriceListRule[]>>("/price-rule")) || {}); }
    catch (error) { setNotice(error instanceof Error ? error.message : "No fue posible cargar los precios."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void Promise.resolve().then(refresh); }, []);

  const list = useMemo(() => buildPriceList(products, groups), [products, groups]);
  const rows = useMemo(() => filterPriceList(list.rows, query), [list.rows, query]);
  const categories = useMemo(() => [...new Set(rows.map(row => row.category))], [rows]);
  const span = list.columns.length + 2;

  return <section className="price-list" aria-label="Lista de precios">
    <header className="price-rules-header">
      <div><p>PRECIOS</p><h2>Lista de precios</h2><span>Precio por par, IVA incluido, según los pares que lleve el cliente de cada producto.</span></div>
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
            </th>
            {row.missing
              ? <td colSpan={list.columns.length || 1} className="price-list-missing">Sin escalas de precio</td>
              : list.columns.map(column => <td key={column.key} className="num">{row.prices[column.key] === undefined ? "—" : money(row.prices[column.key])}</td>)}
            <td className={`num${row.stock ? "" : " price-list-out"}`}>{row.stock ? pairs(row.stock) : "Agotado"}</td>
          </tr>)}
        </tbody>)}
      </table>
    </div>}
  </section>;
}
