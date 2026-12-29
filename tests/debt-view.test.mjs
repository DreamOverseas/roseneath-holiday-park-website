import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, missingSettings, validateSettings, memberTenantId } from '../src/generated/member-settings.mjs';
import { summarize } from '../src/generated/domain.mjs';
import { periodDebt, totalOutstandingDebt } from '../src/finance/presentation.mjs';

test('saved per-member debts drive totals, retaining zero and decimal values', () => {
  const summary = summarize([{ type: 'Payment', amountCents: 10000, period: '', date: '2026-11-01', key: 'payment' }]);
  const original = defaultSettings({ SiteNumber: '21', TenantType: 'Annual' });
  const changed = { ...original, OutstandingDebtA: '5000.25', OutstandingDebtB: 0 };
  assert.equal(periodDebt(summary, 'A', changed), 500025);
  assert.equal(periodDebt(summary, 'B', changed), 0);
  assert.equal(totalOutstandingDebt(summary, changed), 683625);
  assert.equal(totalOutstandingDebt(summary, original), 570800);
  assert.deepEqual(validateSettings({ OutstandingDebtA: '0.00', OutstandingDebtB: '50.05' }), { OutstandingDebtA: 0, OutstandingDebtB: 50.05 });
});
