import test from "node:test";
import assert from "node:assert/strict";
import { salesToday, salesRange, validSalesRange, saleProductName, saleSource } from "../app/lib/sales-workspace.ts";

test("local sales day does not roll over with UTC", () => {
  assert.equal(salesToday(new Date("2026-10-11T02:00:00Z")), "2026-10-10");
});
test("week includes all Monday to Sunday dates, including year boundaries", () => {
  assert.deepEqual(salesRange("week", "2026-10-11"), { start: "2026-10-05", end: "2026-10-11" });
  assert.deepEqual(salesRange("week", "2026-01-01"), { start: "2025-12-29", end: "2026-01-04" });
});
test("day and year support historical anchors", () => {
  assert.deepEqual(salesRange("day", "2025-02-20"), { start: "2025-02-20", end: "2025-02-20" });
  assert.deepEqual(salesRange("year", "2025-02-20"), { start: "2025-01-01", end: "2025-12-31" });
});
test("reject incomplete and inverted ranges", () => {
  assert.equal(validSalesRange({ start: "", end: "2026-10-01" }), false);
  assert.equal(validSalesRange({ start: "2026-10-10", end: "2026-10-01" }), false);
  assert.equal(validSalesRange({ start: "2026-10-10", end: "2026-10-10" }), true);
  assert.equal(validSalesRange({ start: "2026-02-30", end: "2026-03-01" }), false);
});
test("product identity keeps category and gender; never guesses legacy sale source", () => {
  assert.equal(saleProductName({ name: "CALCETA", category: { name: "CARICATURA" }, gender: "Niña" }), "CALCETA · CARICATURA · Niña");
  assert.equal(saleSource("CHAT"), "Chat");
  assert.equal(saleSource(null), "Sin origen registrado");
});

test("precio manual: vacío usa el configurado; acepta pesos con comas", async () => {
  const { manualPrice } = await import("../app/lib/sales-workspace.ts");
  assert.equal(manualPrice(""), null);
  assert.equal(manualPrice("   "), null);
  assert.equal(manualPrice("8.5"), 8.5);
  assert.equal(manualPrice("$1,250.50"), 1250.5);
  assert.equal(manualPrice("0"), 0);
  assert.equal(manualPrice("-3"), undefined);
  assert.equal(manualPrice("8.555"), undefined);
  assert.equal(manualPrice("abc"), undefined);
  assert.equal(manualPrice("20000000"), undefined);
});

test("canal de venta: Merlyn Seller por defecto, Marketplace y Mercado Libre", async () => {
  const { saleChannel, SALE_CHANNELS } = await import("../app/lib/sales-workspace.ts");
  assert.deepEqual(SALE_CHANNELS.map(([value]) => value), ["MERLYN_SELLER", "MARKETPLACE", "MERCADO_LIBRE"]);
  assert.equal(saleChannel(null), "Merlyn Seller");
  assert.equal(saleChannel("MARKETPLACE"), "Marketplace");
  assert.equal(saleChannel("MERCADO_LIBRE"), "Mercado Libre");
});
