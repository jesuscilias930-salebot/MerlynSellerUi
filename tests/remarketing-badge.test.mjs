import test from 'node:test';
import assert from 'node:assert/strict';
import { remarketingAgo, remarketingBadge, remarketedHere } from '../app/lib/remarketing-badge.ts';

test('etiqueta del último remarketing', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(remarketingAgo('2026-12-10T08:00:00Z', now), 'hoy');
  assert.equal(remarketingAgo('2026-12-09T10:00:00Z', now), 'ayer');
  assert.equal(remarketingAgo('2026-12-07T10:00:00Z', now), 'hace 3 días');
  assert.equal(remarketingAgo('2026-11-10T10:00:00Z', now), 'hace 4 sem');
  assert.equal(remarketingAgo('2026-12-11T09:00:00Z', now), 'programado');
  assert.equal(remarketingBadge({ at: '2026-12-08T10:00:00Z', name: 'remarketin120', inColumn: true }, now), '📣 hace 2 días · remarketin120');
  assert.equal(remarketedHere({ at: 'x', name: 'y', inColumn: false }), false);
  assert.equal(remarketedHere(null), false);
});
