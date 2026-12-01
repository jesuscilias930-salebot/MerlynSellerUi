import test from 'node:test';
import assert from 'node:assert/strict';
import { timeoutDraft, timeoutMinutes, timeoutSummary } from '../app/lib/follow-ups.ts';

test('espera del ⏳: mínimo 30 min, máximo 90 días', () => {
  assert.deepEqual(timeoutMinutes('3', 'days'), { minutes: 4320 });
  assert.deepEqual(timeoutMinutes('2', 'hours'), { minutes: 120 });
  assert.match(timeoutMinutes('10', 'minutes').error, /mínima/);
  assert.match(timeoutMinutes('91', 'days').error, /máxima/);
  assert.match(timeoutMinutes('', 'days').error, /cuánto/);
});

test('resumen y borrador', () => {
  const names = { r2: 'R2' };
  assert.equal(timeoutSummary({ waitMinutes: 4320, targetColumnId: 'r2' }, id => names[id]), '3 días sin respuesta → R2');
  assert.match(timeoutSummary({ waitMinutes: 60, targetColumnId: 'x' }, () => undefined), /columna eliminada/);
  assert.deepEqual(timeoutDraft(null), { waitValue: '3', waitUnit: 'days', targetColumnId: '', isActive: true, startFrom: 'last_message' });
  assert.deepEqual(timeoutDraft({ id: 't', columnId: 'c', targetColumnId: 'r2', waitMinutes: 120, isActive: false }), { waitValue: '2', waitUnit: 'hours', targetColumnId: 'r2', isActive: false, startFrom: 'last_message' });
  assert.equal(timeoutSummary({ waitMinutes: 300, targetColumnId: 'r2', startFrom: 'remarketing' }, id => names[id]), '5 h sin respuesta al remarketing → R2');
});

import { templateFitsButtons, stepIssues } from '../app/lib/follow-ups.ts';
test('plantilla gratis con botones: solo respuesta rápida y encabezado de texto', () => {
  const quick = { components: [{ type: 'HEADER', format: 'TEXT' }, { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY' }, { type: 'QUICK_REPLY' }] }] };
  assert.equal(templateFitsButtons(quick), true);
  assert.equal(templateFitsButtons({ components: [{ type: 'BUTTONS', buttons: [{ type: 'URL' }] }] }), false);
  assert.equal(templateFitsButtons({ components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY' }] }] }), false);
  assert.equal(templateFitsButtons({ components: [{ type: 'BODY' }] }), false);
  assert.deepEqual(stepIssues([{ waitMinutes: 60, templateInWindow: true }]), ['Paso 1: escribe un mensaje o elige fotos, video o plantilla.', 'Paso 1: elige la plantilla que se enviará con sus botones.']);
});
