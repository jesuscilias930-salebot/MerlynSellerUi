// Lista de precios para consulta rápida: una fila por producto (o por grupo de precio cuyos productos
// comparten las mismas escalas) y una columna por rango de pares. Solo lectura; sin costos.

export type PriceListProduct = {
  id: number;
  name: string;
  currentStock?: number | null;
  gender?: string | null;
  pricingGroup?: string | null;
  retailPrice?: number | null;
  category?: { id?: number | null; name?: string | null } | null;
};
export type PriceListRule = { productId: number; ruleName?: string | null; minQuantity: number; maxQuantity: number; pricePerUnit: number };
export type PriceListColumn = { key: string; min: number; max: number; label: string; name: string | null };
export type PriceListRow = {
  key: string;
  label: string;
  category: string;
  variants: string[];
  stock: number;
  prices: Record<string, number>;
  missing: boolean;
  /** Precio de menudeo por par (IVA incluido); null si no tiene. */
  retail: number | null;
  /** Costo interno por par del lote que se vende primero; null si no hay existencias con costo. */
  cost: number | null;
  /** Deportivos y licra se venden por tripar (3 pares). */
  tripar: boolean;
};
export type Profit = { gross: number; net: number };
export type PriceList = { columns: PriceListColumn[]; rows: PriceListRow[] };

/** Rango en pares: 301 o más se muestra «301+». */
export const rangeLabel = (min: number, max: number) => max >= 99999 ? `${min}+` : `${min}–${max}`;
const rangeKey = (min: number, max: number) => `${min}-${max}`;
const capitalize = (value: string) => value ? value[0].toLocaleUpperCase("es-MX") + value.slice(1) : value;
const prefixOf = (name: string) => name.includes(" · ") ? name.slice(0, name.indexOf(" · ")).trim() : null;
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const plainText = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Igual que Control: las categorías deportivas o de licra se venden por tripar. */
export const soldByTripar = (product: PriceListProduct) => /deport|licra/.test(plainText(product.category?.name || ""));
/** Ganancia por par: bruta = precio − costo; sin IVA = (precio − costo) ÷ 1.16. Precio y costo con IVA. */
export function profitOf(price: number | null | undefined, cost: number | null | undefined): Profit | null {
  if (price == null || cost == null || !Number.isFinite(price) || !Number.isFinite(cost)) return null;
  const gross = price - cost;
  return { gross: round2(gross), net: round2(gross / 1.16) };
}
const signature = (rules: PriceListRule[]) => rules.map(rule => `${rule.minQuantity}:${rule.maxQuantity}:${Number(rule.pricePerUnit)}`).sort().join("|");

export function buildPriceList(products: PriceListProduct[], groups: Record<string, PriceListRule[]>, costs: Record<string, number> = {}): PriceList {
  const costOf = (id: number) => { const value = costs[String(id)]; return value == null || !Number.isFinite(Number(value)) ? null : Number(value); };
  const rulesOf = (id: number) => [...(groups[String(id)] || [])].sort((a, b) => a.minQuantity - b.minQuantity);

  // Columnas: todos los rangos usados; el nombre (E1, E2…) solo si todos los productos lo llaman igual.
  const columns = new Map<string, PriceListColumn & { names: Set<string> }>();
  for (const product of products) for (const rule of rulesOf(product.id)) {
    const key = rangeKey(rule.minQuantity, rule.maxQuantity);
    const column = columns.get(key) || { key, min: rule.minQuantity, max: rule.maxQuantity, label: rangeLabel(rule.minQuantity, rule.maxQuantity), name: null, names: new Set<string>() };
    column.names.add((rule.ruleName || "").trim());
    columns.set(key, column);
  }
  const columnList = [...columns.values()].sort((a, b) => a.min - b.min || a.max - b.max)
    .map(({ names, ...column }) => ({ ...column, name: names.size === 1 && [...names][0] ? [...names][0] : null }));

  // Filas: productos del mismo grupo de precio y con escalas idénticas van juntos.
  const buckets = new Map<string, PriceListProduct[]>();
  for (const product of products) {
    const rules = rulesOf(product.id);
    const group = (product.pricingGroup || "").trim().toLowerCase();
    // Juntos solo si además comparten precio de menudeo y costo: así la ganancia mostrada es la de todos.
    const extra = `${product.retailPrice ?? ""}:${costOf(product.id) == null ? "" : round2(costOf(product.id) as number)}`;
    const key = group && rules.length ? `group:${group}:${signature(rules)}:${extra}` : `product:${product.id}`;
    buckets.set(key, [...(buckets.get(key) || []), product]);
  }

  const rows: PriceListRow[] = [...buckets.entries()].map(([key, items]) => {
    const first = items[0];
    const rules = rulesOf(first.id);
    const prefixes = new Set(items.map(item => prefixOf(item.name)));
    const sharedPrefix = prefixes.size === 1 ? [...prefixes][0] : null;
    const label = items.length === 1 ? first.name : sharedPrefix || capitalize((first.pricingGroup || first.name).trim());
    const variants = items.length === 1 ? (first.gender ? [first.gender] : [])
      : items.map(item => item.name.startsWith(`${label} · `) ? item.name.slice(label.length + 3) : item.name);
    return {
      key, label, variants,
      category: first.category?.name?.trim() || "Sin categoría",
      stock: items.reduce((sum, item) => sum + Math.max(0, Number(item.currentStock) || 0), 0),
      prices: Object.fromEntries(rules.map(rule => [rangeKey(rule.minQuantity, rule.maxQuantity), Number(rule.pricePerUnit)])),
      missing: rules.length === 0,
      retail: first.retailPrice == null ? null : Number(first.retailPrice),
      cost: costOf(first.id),
      tripar: soldByTripar(first),
    };
  }).sort((a, b) => a.category.localeCompare(b.category, "es") || a.label.localeCompare(b.label, "es"));

  return { columns: columnList, rows };
}

/** Filtra por producto, variante o categoría (sin distinguir acentos ni mayúsculas). */
export function filterPriceList(rows: PriceListRow[], query: string): PriceListRow[] {
  const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const needle = plain(query.trim());
  if (!needle) return rows;
  return rows.filter(row => plain([row.label, row.category, ...row.variants].join(" ")).includes(needle));
}
