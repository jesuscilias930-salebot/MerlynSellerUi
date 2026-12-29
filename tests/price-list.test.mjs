import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPriceList, filterPriceList, rangeLabel } from '../app/lib/price-list.ts';

const scale = (id, prices) => [[24, 50], [51, 100], [101, 300], [301, 999999]].map(([minQuantity, maxQuantity], i) =>
  ({ productId: id, ruleName: `E${i + 1}`, minQuantity, maxQuantity, pricePerUnit: prices[i] }));
const cat = name => ({ id: name.length, name });

test('agrupa el grupo de precio en una fila y deja los demás solos', () => {
  const products = [
    { id: 1, name: 'Caricatura con licencia · Dama', gender: 'Mujer', pricingGroup: 'caricatura con licencia', currentStock: 3600, category: cat('Caricatura y diseño') },
    { id: 2, name: 'Caricatura con licencia · Caballero', gender: 'Hombre', pricingGroup: 'caricatura con licencia', currentStock: 3600, category: cat('Caricatura y diseño') },
    { id: 3, name: 'Disney niño N3', gender: 'Niño', pricingGroup: 'caricatura con licencia', currentStock: 600, category: cat('Caricatura y diseño') },
    { id: 4, name: 'Tin deportivo', gender: 'Unisex', currentStock: 2880, category: cat('Deportivo') },
    { id: 5, name: 'Tin de licra', gender: 'Unisex', currentStock: 0, category: cat('Deportivo') },
  ];
  const groups = { 1: scale(1, [8.2, 7.8, 7.4, 7]), 2: scale(2, [8.2, 7.8, 7.4, 7]), 3: scale(3, [8.2, 7.8, 7.4, 7]), 4: scale(4, [8.3, 7.9, 7.5, 7.2]) };
  const { columns, rows } = buildPriceList(products, groups);
  assert.deepEqual(columns.map(c => [c.label, c.name]), [['24–50', 'E1'], ['51–100', 'E2'], ['101–300', 'E3'], ['301+', 'E4']]);
  assert.equal(rows.length, 3);
  const caricatura = rows[0];
  assert.equal(caricatura.label, 'Caricatura con licencia');
  assert.deepEqual(caricatura.variants, ['Dama', 'Caballero', 'Disney niño N3']);
  assert.equal(caricatura.stock, 7800);
  assert.equal(caricatura.prices['301-999999'], 7);
  assert.equal(rows.find(r => r.label === 'Tin de licra').missing, true);
  assert.deepEqual(rows.find(r => r.label === 'Tin deportivo').variants, ['Unisex']);
});

test('un producto del grupo con otras escalas va en su propia fila', () => {
  const products = [
    { id: 1, name: 'Económica · Dama', pricingGroup: 'eco', category: cat('A') },
    { id: 2, name: 'Económica · Niño', pricingGroup: 'eco', category: cat('A') },
  ];
  const { rows } = buildPriceList(products, { 1: scale(1, [6.55, 6.08, 5.62, 5.16]), 2: scale(2, [6, 6, 6, 6]) });
  assert.equal(rows.length, 2);
});

test('nombre de escala solo si todos coinciden, filtro sin acentos y etiqueta de rango', () => {
  const products = [{ id: 1, name: 'A', category: cat('X') }, { id: 2, name: 'B', category: cat('X') }];
  const r1 = scale(1, [1, 1, 1, 1]); const r2 = scale(2, [2, 2, 2, 2]); r2[0].ruleName = 'Menudeo';
  const { columns, rows } = buildPriceList(products, { 1: r1, 2: r2 });
  assert.equal(columns[0].name, null);
  assert.equal(columns[1].name, 'E2');
  assert.equal(filterPriceList([{ ...rows[0], label: 'Calceta económica' }], 'ECONOMICA').length, 1);
  assert.equal(rangeLabel(24, 50), '24–50');
  assert.equal(rangeLabel(301, 999999), '301+');
});

test('menudeo, costo y ganancias; tripar en deportivos; separa del grupo si cambia el costo', async () => {
  const { buildPriceList: build, profitOf } = await import('../app/lib/price-list.ts');
  const products = [
    { id: 1, name: 'Caricatura con licencia · Dama', pricingGroup: 'cari', retailPrice: 16.8, category: cat('Caricatura y diseño') },
    { id: 2, name: 'Caricatura con licencia · Caballero', pricingGroup: 'cari', retailPrice: 16.8, category: cat('Caricatura y diseño') },
    { id: 3, name: 'Disney niño N3', pricingGroup: 'cari', retailPrice: 16.89, category: cat('Caricatura y diseño') },
    { id: 4, name: 'Tin deportivo', retailPrice: 17.34, category: cat('Deportivo') },
  ];
  const groups = { 1: scale(1, [8.2, 7.8, 7.4, 7]), 2: scale(2, [8.2, 7.8, 7.4, 7]), 3: scale(3, [8.2, 7.8, 7.4, 7]), 4: scale(4, [8.3, 7.9, 7.5, 7.2]) };
  const { rows } = build(products, groups, { 1: 5.6, 2: 5.6, 3: 5.6278, 4: 5.78 });
  assert.equal(rows.length, 3);
  const cari = rows.find(r => r.label === 'Caricatura con licencia');
  assert.equal(cari.retail, 16.8); assert.equal(cari.cost, 5.6); assert.equal(cari.tripar, false);
  assert.deepEqual(profitOf(cari.retail, cari.cost), { gross: 11.2, net: 9.66 });
  assert.deepEqual(profitOf(16.89, 5.63), { gross: 11.26, net: 9.71 });
  const tin = rows.find(r => r.label === 'Tin deportivo');
  assert.equal(tin.tripar, true);
  assert.deepEqual(profitOf(tin.retail, tin.cost), { gross: 11.56, net: 9.97 });
  assert.equal(profitOf(null, 5), null);
});
