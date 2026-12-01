import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { PERIODS, METHODS, ACCOUNT_STATUSES, REVIEW_STATUSES, ACCOUNT_TAGS, centsFromInput, displayDate, money, summarize, todaySydney } from '../../../backend/strapi/src/api/rhp-finance/services/domain.mjs';
import { transactionAmount, balancePosition, displayBalance, periodDebt, totalOutstandingDebt } from '../../finance/presentation.mjs';
import { DEBT_FIELDS, MAX_NOTE_LENGTH, memberTenantId, defaultSettings } from '../../../backend/strapi/src/api/rhp-finance/services/member-settings.mjs';
import { saveMemberNote, saveMemberSettings, LOCAL_REVIEW, appendEvent, loadFinance, openAccount, reviewMembers, setFinanceToken } from '../../finance/store';
import '../../Css/FinanceDepartment.css';
import BankImportReview from './BankImportReview';

const nameOf = member => [member.FirstName, member.LastName].filter(Boolean).join(' ') || 'Unnamed member';
const otherPayer = member => [member.FirstName2, member.LastName2].filter(Boolean).join(' ') || '—';
const statusClass = status => `rhp-status rhp-status-${status.toLowerCase()}`;
const blankForm = (type, summary) => ({ type, date: todaySydney(), period: '', accountTag: '', amount: '', description: '', basis: '',
  periodStart: '2024-10-11', periodEnd: '2026-10-10', dueDate: todaySydney(), verified: false,
  payer: '', method: 'Bank transfer', reference: '', targetKey: '',
  status: summary?.review?.status || 'Automatic', historicalComplete: summary?.historicalComplete || false, nextPayment: summary?.review?.nextPayment || '' });

function downloadStatement(member, summary, records) {
  const safeCell = value => {
    let text = String(value ?? '');
    if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const rows = [
    ['RHP tenant statement', memberTenantId(member), nameOf(member), LOCAL_REVIEW ? 'LOCAL REVIEW ONLY' : ''],
    ['Historical A total', summary.historicalComplete ? 'Reconciled — see recorded charges' : 'Unknown / incomplete'],
    ['Recorded balance AUD', (Math.abs(summary.balance) / 100).toFixed(2), balancePosition(summary.balance)],
    ['Date', 'Type', 'Period', 'Description', 'Service start', 'Service end', 'Due date', 'Transaction amount AUD (receipts positive; refunds negative)', 'Running account balance AUD', 'Balance position', 'Payer / recipient', 'Method', 'Reference', 'Evidence', 'Verified', 'Recorded by', 'Recorded at', 'Entry key', 'Corrects', 'Bank account', 'Source sheet', 'Source row', 'Source statement', 'Source page'],
    ...summary.rows.map(e => [e.date, e.type, e.period || 'Unassigned', e.description, e.periodStart, e.periodEnd, e.dueDate, (transactionAmount(e) / 100).toFixed(2), (Math.abs(e.balance) / 100).toFixed(2), balancePosition(e.balance), e.payer, e.method, e.reference, e.basis, e.verified ? 'Yes' : 'No', e.actor, e.recordedAt, e.key, e.targetKey, e.accountTag, e.source?.sheet, e.source?.row, e.source?.file, e.source?.page]),
    [], ['Audit events', 'Type', 'Reason / evidence', 'Status', 'Historical complete', 'Next payment', 'Target entry', 'Recorded by', 'Recorded at'],
    ...records.filter(e => ['Review', 'Verify', 'Allocate'].includes(e.type)).map(e => ['', e.type, e.description, e.type === 'Allocate' ? (e.period || 'Unassigned') : e.status, e.historicalComplete, e.nextPayment, e.targetKey, e.actor, e.recordedAt]),
  ];
  const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(safeCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${memberTenantId(member)}-${member.documentId}-statement.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function FinanceDepartment({ members = [], onEditMember, onNoteSaved, standalone = false, sessionToken = '' }) {
  const [accounts, setAccounts] = useState({});
  const [memberSettings, setMemberSettings] = useState({});
  const [settingsForm, setSettingsForm] = useState(null);
  const [noteDraft, setNoteDraft] = useState(null);
  const [noteError, setNoteError] = useState('');
  const [liveMembers, setLiveMembers] = useState([]);
  const [bankTransactions, setBankTransactions] = useState([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('All tenants');
  const [status, setStatus] = useState('All statuses');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [connected, setConnected] = useState(LOCAL_REVIEW || Boolean(sessionToken));
  const [token, setToken] = useState('');
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [allocatingKey, setAllocatingKey] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const allocationRequest = useRef(null);
  const statusRequest = useRef(null);
  const requestId = useRef(null);
  const savingRef = useRef(false);
  const formRef = useRef(null);
  const dialogRef = useRef(null);
  const noteEditRef = useRef(null);
  const ledgerTitleId = useId();
  const baseSource = LOCAL_REVIEW ? (standalone ? reviewMembers : members) : liveMembers;
  const source = useMemo(() => baseSource.map(member => ({ ...member, ...memberSettings[member.documentId] })), [baseSource, memberSettings]);
  const tenants = useMemo(() => source.filter(m => ['Annual', 'Permanent'].includes(m.TenantType) && m.documentId)
    .sort((a, b) => String(a.SiteNumber || '').localeCompare(String(b.SiteNumber || ''), undefined, { numeric: true })), [source]);
  const selected = tenants.find(m => m.documentId === selectedKey);
  const currentNote = selected?.Note ?? '';
  const records = accounts[selectedKey] || [];
  const summary = summarize(records);
  const opened = records.some(e => e.key === 'standard-2024');
  const duplicateSite = selected && tenants.filter(m => String(m.SiteNumber).trim() === String(selected.SiteNumber).trim()).length > 1;

  useEffect(() => {
    if (sessionToken && !LOCAL_REVIEW) setFinanceToken(sessionToken);
    if (!connected) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true); setError('');
    loadFinance().then(result => {
      if (!cancelled) { setAccounts(result.accounts); setMemberSettings(result.memberSettings || {}); setBankTransactions(result.bankTransactions || []); if (result.members) setLiveMembers(result.members); }
    }).catch(err => { if (!cancelled) setError(err.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [connected, revision, sessionToken]);
  useEffect(() => { if (form) formRef.current?.focus(); }, [form?.type]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, [selected?.documentId]);

  const visible = tenants.filter(m => {
    const s = accounts[m.documentId]?.length ? summarize(accounts[m.documentId]).status : 'Review';
    const searchable = [memberTenantId(m), m.SiteNumber, nameOf(m), otherPayer(m), m.Email, m.Email2, m.ContactString, m.Contact, m.ContactString2].join(' ').toLowerCase();
    return (type === 'All tenants' || m.TenantType === type) && (status === 'All statuses' || s === status) && searchable.includes(query.trim().toLowerCase());
  });
  const chooseMember = member => { if (saving) return; setSelectedKey(member.documentId); setSettingsForm(null); setNoteDraft(null); setNoteError(''); setForm(null); setNotice(''); setError(''); requestId.current = null; };
  const closeLedger = () => {
    if (savingRef.current) return false;
    if (noteDraft !== null && noteDraft !== currentNote && !window.confirm('Discard unsaved tenant notes?')) return false;
    dialogRef.current.close();
    setSelectedKey('');
    setForm(null);
    setError('');
    setNotice('');
    return true;
  };
  const finishNoteEdit = () => {
    setNoteDraft(null);
    setNoteError('');
    requestAnimationFrame(() => noteEditRef.current?.focus({ preventScroll: true }));
  };
  const saveNote = async event => {
    event.preventDefault();
    if (savingRef.current || !selected || noteDraft === currentNote) return;
    const memberKey = selected.documentId;
    savingRef.current = true; setSaving(true); setNoteError(''); setNotice('');
    try {
      const { note } = await saveMemberNote(memberKey, { note: noteDraft, previousNote: currentNote });
      if (LOCAL_REVIEW) setMemberSettings(prev => ({ ...prev, [memberKey]: { ...prev[memberKey], Note: note } }));
      else {
        setLiveMembers(prev => prev.map(member => member.documentId === memberKey ? { ...member, Note: note } : member));
        onNoteSaved?.(memberKey, note);
      }
      finishNoteEdit();
      setNotice(LOCAL_REVIEW ? 'Tenant notes saved in this browser.' : 'Tenant notes saved.');
    } catch (err) { setNoteError(err.message); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const begin = type => { setForm(blankForm(type, summary)); setNotice(''); setError(''); requestId.current = null; };
  const update = (field, value) => { setForm(prev => ({ ...prev, [field]: value })); requestId.current = null; };
  const selectPeriod = period => { setForm(prev => ({ ...prev, period, ...(PERIODS[period] ? { periodStart: PERIODS[period].start || '', periodEnd: PERIODS[period].end } : {}) })); requestId.current = null; };
  const changeAllocation = async (row, period) => {
    if (savingRef.current || !selected || row.period === period) return;
    const memberKey = selected.documentId;
    const targetKey = row.targetKey || row.key;
    const changeKey = JSON.stringify([memberKey, targetKey, period]);
    if (allocationRequest.current?.changeKey !== changeKey) allocationRequest.current = { changeKey, requestId: crypto.randomUUID() };
    savingRef.current = true; setSaving(true); setAllocatingKey(row.key); setError(''); setNotice('');
    try {
      const result = await appendEvent(memberKey, {
        type: 'Allocate', targetKey, period,
        description: `Changed transaction allocation from ${PERIODS[row.period]?.title || 'Unassigned'} to ${PERIODS[period]?.title || 'Unassigned'} in transaction history.`,
      }, allocationRequest.current.requestId);
      setAccounts(prev => ({ ...prev, [memberKey]: result.records }));
      allocationRequest.current = null;
      setNotice(LOCAL_REVIEW ? 'Allocation saved in this browser’s local review ledger.' : 'Allocation saved. Account summary updated.');
    } catch (err) { setError(`Allocation could not be confirmed. ${err.message} Refresh accounts to check the saved allocation, or choose the period again to retry.`); }
    finally { savingRef.current = false; setSaving(false); setAllocatingKey(''); }
  };
  const changeStatus = async value => {
    if (savingRef.current || !selected || value === (summary.review?.status || 'Automatic')) return;
    const memberKey = selected.documentId;
    const historicalComplete = summary.historicalComplete;
    const nextPayment = summary.review?.nextPayment || '';
    const changeKey = JSON.stringify([memberKey, value, historicalComplete, nextPayment]);
    if (statusRequest.current?.changeKey !== changeKey) statusRequest.current = { changeKey, requestId: crypto.randomUUID() };
    savingRef.current = true; setSaving(true); setSavingStatus(true); setError(''); setNotice('');
    try {
      const result = await appendEvent(memberKey, {
        type: 'Review', status: value, historicalComplete, nextPayment,
        description: `Changed account status from ${summary.review?.status || 'Automatic'} to ${value} using the status selector.`,
      }, statusRequest.current.requestId);
      setAccounts(prev => ({ ...prev, [memberKey]: result.records }));
      setForm(prev => prev?.type === 'Review' ? { ...prev, status: value } : prev);
      statusRequest.current = null;
      setNotice(LOCAL_REVIEW ? 'Account status saved in this browser’s local review ledger.' : 'Account status saved.');
    } catch (err) { setError(`Status change could not be confirmed. ${err.message} Refresh accounts to check the saved status, or choose the status again to retry.`); }
    finally { savingRef.current = false; setSaving(false); setSavingStatus(false); }
  };
  const saveSettings = async event => {
    event.preventDefault();
    if (savingRef.current || !selected) return;
    const memberKey = selected.documentId;
    savingRef.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const { member } = await saveMemberSettings(memberKey, settingsForm);
      if (LOCAL_REVIEW) setMemberSettings(prev => ({ ...prev, [memberKey]: member }));
      else setLiveMembers(prev => prev.map(row => row.documentId === memberKey ? { ...row, ...member } : row));
      setSettingsForm(null);
      setNotice(LOCAL_REVIEW ? 'Account settings saved in this browser for local review.' : 'Account settings saved to this membership.');
    } catch (err) { setError(err.message); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const selectTarget = key => {
    const target = summary.rows.find(e => e.key === key);
    setForm(prev => ({ ...prev, targetKey: key, ...(target && prev.type !== 'Verify' ? { period: target.period, periodStart: target.periodStart || '', periodEnd: target.periodEnd || '', payer: target.payer || '', method: target.method || 'Bank transfer', reference: '' } : {}) }));
    requestId.current = null;
  };
  const save = async event => {
    event.preventDefault();
    if (savingRef.current || !selected) return;
    savingRef.current = true; setSaving(true); setError(''); setNotice('');
    const memberKey = selected.documentId;
    try {
      let result;
      if (form.type === 'Open') result = await openAccount(memberKey);
      else {
        const payload = { ...form };
        if (!['Review', 'Verify'].includes(form.type)) payload.amountCents = centsFromInput(form.amount);
        requestId.current ||= crypto.randomUUID();
        result = await appendEvent(memberKey, payload, requestId.current);
      }
      setAccounts(prev => ({ ...prev, [memberKey]: result.records }));
      setForm(null); requestId.current = null;
      setNotice(LOCAL_REVIEW ? 'Saved in this browser’s local review ledger. No data was sent to Strapi.' : 'Saved. The account balance has been recalculated.');
    } catch (err) { setError(err.message); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const field = (label, key, inputType = 'text', required = true) => <label className="rhp-field">{label}<input type={inputType} value={form[key]} required={required} maxLength={inputType === 'text' ? 2000 : undefined} onChange={e => update(key, e.target.value)} {...(inputType === 'date' && key === 'date' ? { max: todaySydney() } : {})} /></label>;

  return <section className="rhp-finance" aria-label="Finance Department">
    <div className="rhp-finance-heading"><div><p className="rhp-eyebrow">RHP MEMBERSHIPS</p><h2>Finance Department</h2><p>Annual & permanent tenants · Running ledger · AUD</p></div>
      <button type="button" disabled={loading || saving || !connected} onClick={() => setRevision(v => v + 1)}>Refresh accounts</button></div>
    {LOCAL_REVIEW && <div className="rhp-banner rhp-no-print"><strong>Local review only.</strong> {standalone ? 'Sample tenants for testing. ' : 'Existing member details; separate test finances. '}Financial changes stay in this browser and are not uploaded to Strapi.</div>}
    {!connected && <form className="rhp-connect rhp-no-print" onSubmit={e => { e.preventDefault(); setFinanceToken(token.trim()); setToken(''); setConnected(true); }}><h3>Staff finance access</h3><p>Enter your finance access code to load protected accounts.</p><label className="rhp-field">Finance access code<input type="password" required autoComplete="off" value={token} onChange={e => setToken(e.target.value)} /></label><button className="rhp-primary">Connect</button></form>}
    {connected && !LOCAL_REVIEW && !sessionToken && <button className="rhp-no-print" disabled={saving} onClick={() => { setFinanceToken(''); setConnected(false); setLiveMembers([]); setAccounts({}); setSelectedKey(''); setForm(null); setError(''); }}>Disconnect finance</button>}
    {loading && <p role="status">Loading financial accounts…</p>}
    {error && !selected && <div className="rhp-error" role="alert">{error}</div>}
    {connected && !loading && <>
      <BankImportReview transactions={bankTransactions} members={tenants} />
      <div className="rhp-toolbar rhp-no-print">
        <label className="rhp-field rhp-search">Search tenants<input type="search" placeholder="Tenant ID, site, name, payer, phone or email…" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label className="rhp-field">Member type<select value={type} onChange={e => setType(e.target.value)}>{['All tenants', 'Annual', 'Permanent'].map(v => <option key={v}>{v}</option>)}</select></label>
        <label className="rhp-field">Account status<select value={status} onChange={e => setStatus(e.target.value)}>{['All statuses', ...ACCOUNT_STATUSES].map(v => <option key={v}>{v}</option>)}</select></label>
      </div>
      <div className="rhp-table-wrap rhp-tenant-list rhp-no-print"><table role="table" aria-label="Tenants"><caption>{visible.length} tenants</caption><thead role="rowgroup"><tr role="row">{['Tenant ID / Site', 'Tenant / Other payer', 'Contact', 'Type', 'Status', 'Recorded balance', 'Next payment', 'Ledger'].map(v => <th key={v} scope="col" role="columnheader">{v}</th>)}</tr></thead>
        <tbody role="rowgroup">{visible.map(member => {
          const events = accounts[member.documentId] || [];
          const info = summarize(events);
          return <tr role="row" key={member.documentId} className={selectedKey === member.documentId ? 'rhp-selected' : ''}>
            <td role="cell"><strong>{memberTenantId(member)}</strong><small>Site {member.SiteNumber || '—'}</small></td>
            <td role="cell"><strong>{nameOf(member)}</strong><small>{otherPayer(member)}</small></td>
            <td role="cell" className="rhp-tenant-contact">{member.ContactString || member.Contact || '—'}<small>{member.Email || '—'}</small></td>
            <td role="cell">{member.TenantType}</td><td role="cell"><span className={statusClass(info.status)}>{info.status}</span></td>
            <td role="cell" className="rhp-money"><span className="rhp-tenant-mobile-label" aria-hidden="true">Recorded balance</span>{events.length ? displayBalance(info.balance) : 'Not opened'}<small>{info.historicalComplete ? 'History reconciled' : 'A total unknown'}</small></td>
            <td role="cell"><span className="rhp-tenant-mobile-label" aria-hidden="true">Next payment</span>{displayDate(info.review?.nextPayment)}</td><td role="cell" className="rhp-tenant-ledger"><button disabled={saving} aria-haspopup="dialog" aria-label={`View ledger for ${memberTenantId(member)} ${nameOf(member)}`} onClick={() => chooseMember(member)}>View ledger</button></td>
          </tr>;
        })}</tbody></table>{!visible.length && <p className="rhp-empty">No annual or permanent tenants match these filters.</p>}</div>
      {selected && <dialog className="rhp-ledger-dialog" ref={dialogRef} aria-labelledby={ledgerTitleId}
        onCancel={event => { event.preventDefault(); closeLedger(); }}>
        <article className="rhp-account">
        <header className="rhp-account-heading"><div><p className="rhp-eyebrow">{memberTenantId(selected)} · SITE {selected.SiteNumber}</p><h3 id={ledgerTitleId}>{nameOf(selected)}</h3><p>{selected.TenantType} · Other payer: {otherPayer(selected)}</p></div><button type="button" className="rhp-no-print rhp-ledger-close" disabled={saving} onClick={closeLedger}>Close ledger</button></header>
        <div className="rhp-actions rhp-ledger-actions rhp-no-print"><span className={statusClass(summary.status)}>{summary.status}</span><label className="rhp-field">Set account status<select aria-label="Set tenant account status" disabled={saving} value={summary.review?.status || 'Automatic'} onChange={e => changeStatus(e.target.value)}>{REVIEW_STATUSES.map(v => <option key={v}>{v}</option>)}</select>{savingStatus && <small role="status">Saving status…</small>}</label>{onEditMember && <button disabled={saving} onClick={() => { if (closeLedger()) onEditMember(selected); }}>Member details</button>}<button disabled={!records.length} onClick={() => downloadStatement(selected, summary, records)}>Export statement</button><button disabled={!records.length} onClick={() => window.print()}>Print / PDF</button></div>
        {error && !form && <div className="rhp-error" role="alert">{error}</div>}
        {notice && <div className="rhp-success rhp-no-print" role="status">{notice}</div>}
        {duplicateSite && <p className="rhp-banner">More than one membership uses this site. This ledger belongs only to {nameOf(selected)} (member {selected.documentId}).</p>}
        <section className="rhp-tenant-notes rhp-no-print">
          <div className="rhp-section-heading"><h4>Tenant notes</h4>{noteDraft === null && <button type="button" ref={noteEditRef} disabled={saving} onClick={() => { setNoteDraft(currentNote); setNotice(''); }}>Edit notes</button>}</div>
          {noteDraft === null ? <p className="rhp-note-text">{currentNote || 'No notes recorded.'}</p> :
            <form onSubmit={saveNote}>
              {noteError && <div className="rhp-error" role="alert">{noteError}</div>}
              <label className="rhp-field">Notes<textarea autoFocus rows={5} maxLength={MAX_NOTE_LENGTH} disabled={saving} value={noteDraft} onChange={event => setNoteDraft(event.target.value)} /></label>
              <div className="rhp-actions"><button className="rhp-primary" type="submit" disabled={saving || noteDraft === currentNote}>{saving ? 'Saving…' : 'Save notes'}</button><button type="button" disabled={saving} onClick={finishNoteEdit}>Cancel</button></div>
            </form>}
        </section>
        <div className="rhp-account-grid"><aside className="rhp-summary"><h4>Account summary</h4>
          <p>Tenant ID: <strong>{memberTenantId(selected)}</strong></p>
          <button className="rhp-no-print" disabled={saving} onClick={() => { setSettingsForm(defaultSettings(selected)); setError(''); setNotice(''); }}>Edit account settings</button>
          {settingsForm && <form className="rhp-entry-form rhp-no-print" onSubmit={saveSettings}>
            <h4>Edit account settings</h4><p>Saved only for this membership. Amounts are in AUD.</p>
            <fieldset disabled={saving}>
              <label className="rhp-field">Tenant ID<input required maxLength={80} value={settingsForm.TenantId} onChange={e => setSettingsForm(prev => ({ ...prev, TenantId: e.target.value }))} /></label>
              {Object.entries(DEBT_FIELDS).map(([period, field]) => <label className="rhp-field" key={field}>{period} · {PERIODS[period].title} — Outstanding debt<input required type="number" min="0" max="1000000" step="0.01" value={settingsForm[field]} onChange={e => setSettingsForm(prev => ({ ...prev, [field]: e.target.value }))} /></label>)}
              <div className="rhp-actions"><button className="rhp-primary" type="submit">{saving ? 'Saving…' : 'Save account settings'}</button><button type="button" onClick={() => setSettingsForm(null)}>Cancel</button></div>
            </fieldset>
          </form>}
          <div className="rhp-period rhp-period-unassigned"><strong>Unassigned</strong><small>{summary.rows.filter(e => !e.period).length} transactions awaiting allocation</small><small>Charges {money(summary.periods[''].charges)} · Paid {money(summary.periods[''].paid)}</small><small>Credits {money(summary.periods[''].credits)} · Refunds {money(summary.periods[''].refunds)}</small><div className="rhp-summary-line"><span>{balancePosition(summary.periods[''].balance)}</span><strong>{money(Math.abs(summary.periods[''].balance))}</strong></div><small>Choose a period beside a transaction below. Receipt dates do not assign a period.</small></div>
          {Object.entries(PERIODS).map(([key, period]) => <div className={`rhp-period rhp-period-${key.toLowerCase()}`} key={key}><div><span className="rhp-period-letter">{key}</span><strong>{period.title}</strong></div><small>{period.start ? displayDate(period.start) : 'Up to'} – {displayDate(period.end)}</small>
            <div className="rhp-summary-line"><span>Outstanding debt</span><strong>{periodDebt(summary, key, selected) === null ? 'Unknown' : money(periodDebt(summary, key, selected))}</strong></div>
            {key === 'C' && <small className="rhp-due-note">Payable in advance · due 11/10/2026</small>}
            <small>Total payments received {money(summary.periods[key].paid)}</small>
          </div>)}
          <dl className="rhp-totals"><div><dt>Total payments received</dt><dd>{money(summary.paid)}</dd></div><div className="rhp-balance"><dt>Total outstanding debt</dt><dd>{money(totalOutstandingDebt(summary, selected))}</dd></div></dl>
          <p className="rhp-summary-note">A, B and C are this membership’s saved amounts. Total outstanding debt = A + B + C − all payments received (including Unassigned).{!summary.historicalComplete ? ' Historical records have not been fully reconciled.' : ''}{summary.hasUnverified ? ' Includes unverified records.' : ''}</p>
        </aside><div className="rhp-records"><div className="rhp-section-heading"><div><h4>Transaction history</h4><p>Payments received are positive · Refunds are negative · Account balance shows tenant credit or amount due</p></div></div>
          <div className="rhp-actions rhp-no-print">{!opened && <button disabled={saving} onClick={() => begin('Open')}>Add standard annual charges</button>}{['Charge', 'Payment'].map(t => <button className={t === 'Payment' ? 'rhp-primary' : ''} key={t} disabled={saving} onClick={() => begin(t)}>+ Add {t.toLowerCase()}</button>)}<button disabled={saving} onClick={() => begin('Credit')}>Correct a charge</button><button disabled={saving} onClick={() => begin('Refund')}>Refund / reverse payment</button><button disabled={saving} onClick={() => begin('Review')}>Review account</button><button disabled={saving} onClick={() => begin('Verify')}>Verify record</button></div>
          {!opened && <p className="rhp-banner">Standard annual charges have not been added. Imported payments are recorded separately. Add standard annual charges only after checking this tenant’s fees.</p>}
          <div className="rhp-table-wrap"><table><thead><tr>{['Date / Period', 'Type', 'Description / Evidence', 'Transaction amount (AUD)', 'Account balance (AUD)', 'Payer / Method', 'Reference / Verified'].map(v => <th key={v}>{v}</th>)}</tr></thead><tbody>{summary.rows.map(row => <tr key={row.key}>
            <td>{displayDate(row.date)}<small>{row.period ? PERIODS[row.period]?.title : 'Unassigned'}</small><select className="rhp-no-print rhp-allocation" aria-label={`Allocate ${row.description} ${row.key}`} disabled={saving} value={row.period} onChange={e => changeAllocation(row, e.target.value)}><option value="">Unassigned</option>{Object.entries(PERIODS).map(([key, p]) => <option key={key} value={key}>{p.title}</option>)}</select>{allocatingKey === row.key && <small role="status">Saving allocation…</small>}</td><td><span className={`rhp-entry rhp-entry-${row.type.toLowerCase()}`}>{row.type}</span>{row.accountTag && <small className={`rhp-bank-tag rhp-bank-${row.accountTag.toLowerCase()}`}>{row.accountTag}</small>}</td>
            <td className="rhp-description"><strong>{row.description}</strong>{row.periodStart && <small>Service: {displayDate(row.periodStart)} – {displayDate(row.periodEnd)}</small>}{row.dueDate && <small>Due: {displayDate(row.dueDate)}</small>}<small>{row.basis}</small><small>By {row.actor} · {displayDate(row.recordedAt)}</small>{row.targetKey && <small>Corrects: {row.targetKey}</small>}</td>
            <td className={`rhp-money ${transactionAmount(row) < 0 ? 'rhp-negative' : ''}`}>{money(transactionAmount(row))}</td><td className="rhp-money">{money(Math.abs(row.balance))}<small>{balancePosition(row.balance)}</small></td><td>{row.payer || '—'}<small>{row.method || '—'}</small></td><td>{row.reference || '—'}<small>{row.verified ? 'Verified' : 'Unverified'}</small></td>
          </tr>)}</tbody></table>{!summary.rows.length && <p className="rhp-empty">No financial transactions recorded.</p>}</div>
          {form && <form className="rhp-entry-form rhp-no-print" onSubmit={save}><h4 ref={formRef} tabIndex={-1}>{form.type === 'Open' ? 'Confirm opening charges' : `${form.type} record`}</h4>
            {error && <div className="rhp-error" role="alert">{error}</div>}
            <fieldset disabled={saving}>
            {form.type === 'Open' ? <><p>Confirm this member owes A$1,936 for each full year: 11/10/2024–10/10/2025, 11/10/2025–10/10/2026 and 11/10/2026–10/10/2027. No payment or historical A amount is assumed.</p><label className="rhp-check"><input type="checkbox" required /> I have checked these standard charges for this member. Any exemptions will be recorded as credits with evidence.</label></> : <>
              {['Credit', 'Refund', 'Verify'].includes(form.type) && <label className="rhp-field">Original record<select value={form.targetKey} required onChange={e => selectTarget(e.target.value)}><option value="">Choose a record…</option>{summary.rows.filter(e => form.type === 'Verify' ? !e.verified : e.type === (form.type === 'Credit' ? 'Charge' : 'Payment')).map(e => <option key={e.key} value={e.key}>{displayDate(e.date)} · {e.description} · {money(e.amountCents)}</option>)}</select></label>}
              {form.type === 'Review' ? <div className="rhp-form-grid"><label className="rhp-field">Account status<select value={form.status} onChange={e => update('status', e.target.value)}>{REVIEW_STATUSES.map(v => <option key={v}>{v}</option>)}</select></label>{field('Next payment date (optional)', 'nextPayment', 'date', false)}<label className="rhp-check rhp-wide"><input type="checkbox" checked={form.historicalComplete} onChange={e => update('historicalComplete', e.target.checked)} /> Historical A charges and payments have been fully reconciled against source records (including a verified nil balance, if applicable).</label></div> : form.type !== 'Verify' && <div className="rhp-form-grid">
                {field('Transaction date', 'date', 'date')}<label className="rhp-field">Financial period<select value={form.period} disabled={['Credit', 'Refund'].includes(form.type)} onChange={e => selectPeriod(e.target.value)}><option value="">Unassigned</option>{Object.keys(PERIODS).map(key => <option key={key} value={key}>{key} · {PERIODS[key].title}</option>)}</select></label><label className="rhp-field">Bank account tag (optional)<select value={form.accountTag} onChange={e => update('accountTag', e.target.value)}><option value="">No tag</option>{ACCOUNT_TAGS.map(tag => <option key={tag}>{tag}</option>)}</select></label>
                <label className="rhp-field">Amount (AUD)<input required inputMode="decimal" placeholder="0.00" value={form.amount} onChange={e => update('amount', e.target.value)} /></label>
                {['Charge', 'Credit'].includes(form.type) ? <>{field('Service period start', 'periodStart', 'date')}{field('Service period end', 'periodEnd', 'date')}{form.type === 'Charge' && field('Due date', 'dueDate', 'date')}</> : <>{field('Payer / recipient', 'payer')}<label className="rhp-field">Payment method<select value={form.method} onChange={e => update('method', e.target.value)}>{METHODS.map(v => <option key={v}>{v}</option>)}</select></label>{field('Bank / receipt reference', 'reference')}</>}
              </div>}
              <label className="rhp-field">{['Review', 'Verify'].includes(form.type) ? 'Reason / verification evidence' : 'Description / correction reason'}<textarea required maxLength={2000} value={form.description} onChange={e => update('description', e.target.value)} /></label>
              {!['Review', 'Verify'].includes(form.type) && <>{field('Source / evidence (invoice, old-owner record or receipt)', 'basis')}<label className="rhp-check"><input type="checkbox" checked={form.verified} onChange={e => update('verified', e.target.checked)} /> Verified against source records</label><p className="rhp-summary-note">Choose a period only when the allocation is known. Otherwise leave Unassigned.</p></>}
            </>}
            <div className="rhp-actions"><button type="submit" className="rhp-primary">{saving ? 'Saving…' : form.type === 'Open' ? 'Confirm & open account' : 'Save record'}</button><button type="button" onClick={() => setForm(null)}>Cancel</button></div></fieldset>
          </form>}
          <details className="rhp-audit"><summary>Account status, allocation & verification history ({records.filter(e => ['Review', 'Verify', 'Allocate'].includes(e.type)).length})</summary>{records.filter(e => ['Review', 'Verify', 'Allocate'].includes(e.type)).map(e => <div key={e.key}><strong>{e.type}{e.status ? ` · ${e.status}` : ''}{e.type === 'Allocate' ? ` · ${PERIODS[e.period]?.title || 'Unassigned'}` : ''}</strong><p>{e.description}</p><small>{e.actor} · {displayDate(e.recordedAt)}{e.type === 'Review' ? ` · A history: ${e.historicalComplete ? 'complete' : 'incomplete'} · Next payment: ${displayDate(e.nextPayment)}` : ` · Entry: ${e.targetKey}`}</small></div>)}</details>
        </div></div>
        <footer className="rhp-legend">{[['Current', 'Reconciled, no amount outstanding'], ['Review', 'Incomplete history, unverified or staff review'], ['Overdue', 'Reconciled account with past-due charges'], ['Disputed', 'Amount disputed'], ['Arrangement', 'Payment arrangement recorded']].map(([label, text]) => <span key={label}><span className={statusClass(label)}>{label}</span> {text}</span>)}</footer>
        </article></dialog>}
    </>}
  </section>;
}
