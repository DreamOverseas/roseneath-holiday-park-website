'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const BANK = 'api::rhp-bank-transaction.rhp-bank-transaction';
const FINANCE = 'api::rhp-finance-event.rhp-finance-event';
const MEMBERS = 'api::rhp-membership.rhp-membership';
const identity = row => JSON.stringify([row.accountTag, row.date, row.description, row.debitCents, row.creditCents, row.balanceCents]);

async function main() {
  const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const { allocatedTransactions, bankAccountPeriod, validateEvent } = await import(pathToFileURL(path.join(process.cwd(), 'src/api/rhp-finance/services/domain.mjs')));
  const { matchTransaction } = await import('./match-bank-import.mjs');
  const app = await require('./open-strapi-deploy-db.cjs')();
  try {
    const bank = app.db.query(BANK);
    const finance = app.db.query(FINANCE);
    const members = await app.documents(MEMBERS).findMany({
      status: 'published', filters: { TenantType: { $in: ['Annual', 'Permanent'] } },
      fields: ['SiteNumber', 'FirstName', 'LastName', 'FirstName2', 'LastName2'],
    });
    const summary = { bankCreated: 0, paymentsCreated: 0, allocationsCreated: 0, accounts: {} };
    const now = new Date().toISOString();
    const actor = 'RHP bank statement import';
    await app.db.transaction(async () => {
      const storedRows = await bank.findMany();
      const stored = new Map(storedRows.map(row => [identity(row), row]));
      const input = new Set(rows.map(identity));
      if (stored.size !== storedRows.length || input.size !== rows.length ||
          new Set(rows.map(row => row.sourceKey)).size !== rows.length) throw Error('Ambiguous bank transaction identities');
      if (storedRows.some(row => !input.has(identity(row)))) throw Error('Workbook is missing transactions already in the bank register');
      const existingEvents = await finance.findMany({ orderBy: { id: 'asc' } });
      const history = new Map();
      const eventKeys = new Set();
      for (const row of existingEvents) {
        const records = history.get(row.memberKey) || [];
        records.push({ ...row.payload, key: row.eventKey.slice(row.memberKey.length + 1) });
        history.set(row.memberKey, records);
        eventKeys.add(row.eventKey);
      }
      const effective = new Map([...history].map(([member, records]) =>
        [member, new Map(allocatedTransactions(records).map(record => [record.key, record]))]));
      for (const row of rows) {
        const period = bankAccountPeriod(row.accountTag);
        if (!period) throw Error('Unexpected source account');
        const account = summary.accounts[row.accountTag] ||= { period, rows: 0, newRows: 0, matched: 0, newPayments: 0, debitCents: 0, creditCents: 0 };
        account.rows++;
        account.debitCents += row.debitCents;
        account.creditCents += row.creditCents;
        let transaction = stored.get(identity(row));
        const existing = Boolean(transaction);
        if (!existing) {
          const { memberKey, matchStatus, matchReason, candidates } = matchTransaction(row, members);
          // Current membership alone cannot establish who occupied a site before acquisition.
          const hold = period === 'A' && memberKey && matchReason !== 'Name and explicit site agree';
          transaction = { ...row, memberKey: hold ? '' : memberKey, matchStatus: hold ? 'Review' : matchStatus,
            matchReason: hold ? 'Confirm the historical tenant before posting this receipt' : matchReason, candidates };
          await bank.create({ data: transaction });
          summary.bankCreated++;
          account.newRows++;
        }
        const { sourceKey, date, description, debitCents, creditCents, accountTag, memberKey, matchReason, source } = transaction;
        if (!memberKey) continue;
        if (debitCents || !creditCents) throw Error('Linked bank row is not an incoming payment');
        account.matched++;
        const key = `bank-${sourceKey}`;
        if (existing) {
          const payment = effective.get(memberKey)?.get(key);
          if (payment?.type !== 'Payment' || payment.amountCents !== creditCents ||
              payment.source?.fingerprint !== source.fingerprint) throw Error('Existing tenant payment does not match its bank record');
          if (payment.period === period) continue;
          const allocationKey = `${memberKey}:bank-acquisition-${period}-${sourceKey}`;
          if (eventKeys.has(allocationKey)) throw Error('A later manual allocation conflicts with the bank refresh');
          const payload = validateEvent({ type: 'Allocate', period, targetKey: key,
            description: `Reclassified imported ${accountTag} bank payment to ${period} based on its source account.` }, history.get(memberKey));
          await finance.create({ data: { eventKey: allocationKey, memberKey, payload, actor, recordedAt: now } });
          summary.allocationsCreated++;
          continue;
        }
        const statement = source.page == null ? source.file : `${source.file} p${source.page}`;
        const payload = validateEvent({
          type: 'Payment', period, date, amountCents: creditCents, description,
          basis: `${source.workbook}; ${source.sheet}; row ${source.row}; ${statement}. ${matchReason}.`,
          payer: description, method: /\bCASH\b/i.test(description) ? 'Cash' : 'Bank transfer',
          reference: `${statement}; ${source.sheet} row ${source.row}`, accountTag, source, verified: false,
        });
        await finance.create({ data: { eventKey: `${memberKey}:${key}`, memberKey, payload, actor, recordedAt: now } });
        summary.paymentsCreated++;
        account.newPayments++;
      }
    });
    console.log('RHP_BANK_REFRESH_OK ' + JSON.stringify(summary));
  } finally {
    await app.destroy();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
