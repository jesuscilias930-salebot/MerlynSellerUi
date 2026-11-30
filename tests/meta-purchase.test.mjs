import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseIssue, purchaseResultMessage, suggestedValue } from '../app/lib/meta-purchase.ts';

test('mensajes del resultado de reportar compra a Meta', () => {
  assert.equal(purchaseResultMessage({ sent: true }).ok, true);
  assert.match(purchaseResultMessage({ duplicate: true }).text, /hoy/);
  assert.match(purchaseResultMessage({ skipped: true, reason: 'not_attributed_to_ctwa' }).text, /anuncio/);
  assert.match(purchaseResultMessage({ skipped: true, reason: 'configuration' }).text, /META_CAPI/);
  assert.equal(purchaseResultMessage({ sent: false, error: 'x' }).ok, false);
});

test('monto sugerido y validación', () => {
  assert.equal(suggestedValue('829.20'), '829.2');
  assert.equal(suggestedValue(null), '');
  assert.equal(purchaseIssue('', '1'), 'Escribe el monto de la compra.');
  assert.equal(purchaseIssue('829.2', '0'), 'Escribe cuántas piezas o paquetes compró.');
  assert.equal(purchaseIssue('829.2', '1'), '');
});
