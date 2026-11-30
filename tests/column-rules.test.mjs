import test from 'node:test';
import assert from 'node:assert/strict';
import { nationalNumber, ruleIssues, rulePayload, splitPhrases, testRules } from '../app/lib/column-rules.ts';

test('separa frases por renglón o coma y valida', () => {
  assert.deepEqual(splitPhrases('precio de mayoreo\n distribuidor , ,'), ['precio de mayoreo', 'distribuidor']);
  assert.deepEqual(ruleIssues({ name: '', phrases: '', areaCodes: '', matchMode: 'contains', columnId: '', isActive: true }).length, 3);
  assert.deepEqual(rulePayload({ name: ' Mayoreo ', phrases: 'a, b', areaCodes: '272, (278) 272', matchMode: 'exact', columnId: 'c', isActive: false }), { name: 'Mayoreo', phrases: ['a', 'b'], areaCodes: ['272', '278'], matchMode: 'exact', columnId: 'c', isActive: false, adMatch: null, quoteBundle: null });
});

test('prueba un mensaje como lo hará el servidor', () => {
  const rules = [{ id: 'r1', phrases: ['precio de mayoreo'], matchMode: 'contains', isActive: true }, { id: 'r2', phrases: ['hola'], matchMode: 'exact', isActive: true }];
  assert.equal(testRules(rules, '¿Cuál es el PRECIO de mayoreo?')?.id, 'r1');
  assert.equal(testRules(rules, 'Hola!')?.id, 'r2');
  assert.equal(testRules(rules, 'hola, precio'), null);
});

test('prueba por lada como el servidor', () => {
  const rules = [
    { id: 'general', phrases: ['catalogo'], matchMode: 'contains', isActive: true },
    { id: 'orizaba', phrases: ['catalogo'], areaCodes: ['272'], matchMode: 'contains', isActive: true },
    { id: 'cdmx', phrases: [], areaCodes: ['55'], matchMode: 'contains', isActive: true },
  ];
  assert.equal(testRules(rules, 'el catálogo', '272 123 4567')?.id, 'orizaba');
  assert.equal(testRules(rules, 'el catálogo', '+52 1 33 1111 2222')?.id, 'general');
  assert.equal(testRules(rules, 'hola', '5215512345678')?.id, 'cdmx');
  assert.equal(testRules(rules, 'hola', ''), null);
  assert.equal(nationalNumber('fb:123'), null);
  assert.ok(ruleIssues({ name: 'x', phrases: '', areaCodes: '2721234567', matchMode: 'contains', columnId: 'c', isActive: true })[0].includes('no es una lada'));
  assert.deepEqual(ruleIssues({ name: 'x', phrases: '', areaCodes: '272', matchMode: 'contains', columnId: 'c', isActive: true }), []);
});

import { adMatches, addAdTerm } from '../app/lib/column-rules.ts';
test('reglas por anuncio: palabra del anuncio o su id; no se prueban con texto', () => {
  const ad = { sourceId: '120211', headline: 'Caja Emprendedora 120 pares', body: null, sourceUrl: null };
  assert.equal(adMatches('120', ad), true);
  assert.equal(adMatches('120', { sourceId: '', headline: 'CE120 - Video 2 Mostrando caja 2', body: '', sourceUrl: '' }), true);
  assert.equal(adMatches('120', { sourceId: '', headline: 'Caja 1200 pares', body: '', sourceUrl: '' }), false);
  assert.equal(adMatches('120211', ad), true);
  assert.equal(adMatches('12', ad), false, 'palabras completas');
  assert.equal(adMatches('hoodie', ad), false);
  assert.deepEqual(ruleIssues({ name: 'Anuncio 120', phrases: '', areaCodes: '', matchMode: 'contains', columnId: 'c', isActive: true, adMatch: '120' }), []);
  assert.equal(testRules([{ id: 'a', phrases: [], areaCodes: [], matchMode: 'contains', isActive: true, adMatch: '120' }], 'hola'), null);
});

test('varios anuncios en una regla: basta con uno', () => {
  const ad = (headline, sourceId = '') => ({ sourceId, headline, body: '', sourceUrl: '' });
  assert.equal(adMatches('CE120, CE240', ad('CE240 - Video 1')), true);
  assert.equal(adMatches('CE120\nCE240', ad('CE120 - Video 4')), true);
  assert.equal(adMatches('CE120, CE240', ad('Hoodies S25')), false);
  assert.equal(adMatches('CE120, 999', ad('Otro', '999')), true, 'por id');
  assert.equal(addAdTerm('CE120', '999'), 'CE120, 999');
  assert.equal(addAdTerm('CE120, 999', '999'), 'CE120, 999');
});

test('la regla guarda el paquete del cotizador', () => {
  const draft = { name: 'CE120', phrases: '', areaCodes: '', matchMode: 'contains', columnId: 'c', isActive: true, adMatch: 'CE120', quoteBundle: { id: '12', name: 'Caja 120' } };
  assert.deepEqual(rulePayload(draft).quoteBundle, { id: '12', name: 'Caja 120' });
});
