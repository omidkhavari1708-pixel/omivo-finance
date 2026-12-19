import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allowedLedger, amountInput, balances, freshLedger, fromPersian, impactedClosed,
  itemTotal, monthLabel, monthLength, monthOf, monthStart, nearbyMonth, summarize, type Entry, type Kind,
} from '../src/model';

const row = (id: string, kind: Kind, amount: number, date: string): Entry => ({
  id, kind, amount, date, title: id, created: '2025-03-20T12:05:00Z', person: '', category: '',
  reason: '', reference: '', notes: '', method: 'نقدی', attachments: [], items: [],
});

test('accepts Persian, Arabic and Latin digits, and rejects fractional or unsafe money', () => {
  assert.equal(amountInput('۲٬۵۰۰'), 2500);
  assert.equal(amountInput('٢٥٠٠'), 2500);
  assert.equal(amountInput('2,500'), 2500);
  assert.ok(Number.isNaN(amountInput('۲٫۵')));
  assert.ok(Number.isNaN(amountInput('9007199254740992')));
  assert.equal(itemTotal({ name: 'پارچه', quantity: 1.25, unit: 'متر', price: 102 }), 128);
});

test('finds the Persian leap day and Nowruz boundaries', () => {
  assert.equal(monthLength('1403-12'), 30);
  assert.equal(fromPersian(1403, 12, 30), '2025-03-20');
  assert.equal(fromPersian(1404, 12, 30), '');
  assert.equal(monthOf('2025-03-21'), '1404-01');
  assert.equal(monthLabel('1404-01'), 'فروردین ۱۴۰۴');
  assert.equal(nearbyMonth('1404-01', -1), '1403-12');
  for (const year of [1200, 1300, 1399, 1400, 1404, 1420, 1599, 1600]) {
    for (let month = 1; month <= 12; month++) {
      const key = year + '-' + String(month).padStart(2, '0');
      assert.equal(monthOf(monthStart(key)), key);
      assert.ok([29, 30, 31].includes(monthLength(key)));
    }
  }
});

test('derives chronological running balances and carries previous-month funds once', () => {
  const opening = row('a', 'adjust', 500, '2025-03-20');
  const received = row('b', 'deposit', 500, '2025-03-21');
  const spent = row('c', 'expense', 750, '2025-03-21');
  const refund = row('d', 'refund', 100, '2025-03-24');
  const returned = row('e', 'return', 200, '2025-03-25');
  const adjustment = row('f', 'adjust', -200, '2025-03-26');
  const list = [refund, returned, spent, opening, adjustment, received];
  const running = balances(list);
  assert.deepEqual([...running.byId.values()], [500, 1000, 250, 350, 150, -50]);
  const report = summarize(list, '1404-01');
  assert.equal(report.opening, 500);
  assert.equal(report.totals.deposit, 500);
  assert.equal(report.totals.expense, 750);
  assert.equal(report.closing, -50);
  assert.equal(report.missing.length, 1);
});

test('detects later closed months affected by a change in money', () => {
  const ledger = freshLedger();
  ledger.periods['1404-01'] = { closed: true, actual: 0, expected: 0, disposition: 'carry' };
  ledger.periods['1404-02'] = { closed: true, actual: 0, expected: 0, disposition: 'carry' };
  const entry = row('a', 'deposit', 100, '2025-03-21');
  assert.deepEqual(impactedClosed(ledger, entry, { ...entry, title: 'renamed' }), ['1404-01']);
  assert.deepEqual(impactedClosed(ledger, entry, { ...entry, amount: 120 }), ['1404-01', '1404-02']);
  assert.deepEqual(impactedClosed(ledger, entry), ['1404-01', '1404-02']);
});

test('rejects duplicate IDs, unsafe ledger balances and malformed backup metadata', () => {
  const ledger = freshLedger();
  assert.ok(allowedLedger(ledger));
  const entry = row('a', 'deposit', 100, '2025-03-21');
  assert.equal(allowedLedger({ ...ledger, entries: [entry, entry] }), false);
  assert.equal(allowedLedger({ ...ledger, entries: [{ ...entry, amount: Number.MAX_SAFE_INTEGER }, { ...entry, id: 'b' }] }), false);
  assert.equal(allowedLedger({ ...ledger, periods: { '1404-15': {} } }), false);
});
