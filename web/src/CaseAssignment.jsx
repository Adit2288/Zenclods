import React, { useState, useEffect } from 'react';
import { ShieldCheck, UserRoundCheck } from 'lucide-react';
import { useApp, api } from './ui';

export default function CaseAssignment({ record }) {
  const { me, version, refresh, notify } = useApp();
  const admin = me.user_role === 'ADMIN';
  const closed = record.phase === 'RESOLVED';
  const [officers, setOfficers] = useState(null);
  const [selected, select] = useState(String(record.officer_id ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    select(String(record.officer_id ?? ''));
  }, [record.ref, record.officer_id]);
  useEffect(() => {
    if (!admin || closed) return;
    let active = true;
    setError('');
    api('filings/' + record.ref + '/officers')
      .then((rows) => {
        if (active) setOfficers(rows);
      })
      .catch((e) => {
        if (active) {
          setOfficers(null);
          setError(e.message);
        }
      });
    return () => {
      active = false;
    };
  }, [record.ref, admin, closed, version, retry]);
  async function assign(e) {
    e.preventDefault();
    if (busy || !officers?.some((o) => String(o.id) === selected)) return;
    setBusy(true);
    try {
      await api('filings/' + record.ref + '/assignment', { officer: selected }, 'PATCH');
      refresh();
      notify('Officer assignment saved.');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  const current = String(record.officer_id ?? '');
  const unavailable = current && officers && !officers.some((o) => String(o.id) === current);
  return (
    <article className="case-assignment">
      <h3>
        <ShieldCheck /> Case assignment
      </h3>
      <div className="assignment-summary">
        <div>
          <small>Police station</small>
          <strong>{record.station || 'Not assigned'}</strong>
        </div>
        <div>
          <small>Investigating officer</small>
          <strong>{record.officer || 'Awaiting assignment'}</strong>
        </div>
      </div>
      {closed ? (
        <small>Resolved cases are closed to reassignment.</small>
      ) : (
        admin &&
        (error ? (
          <div role="alert">
            <small>{error}</small>
            <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
          </div>
        ) : officers === null ? (
          <small>Loading station officers…</small>
        ) : officers.length === 0 ? (
          <p>
            No police officers are registered at this station. Open Accounts to grant a registered
            user the POLICE role and select this station.
          </p>
        ) : (
          <form onSubmit={assign}>
            {unavailable && (
              <small>
                The previous officer is no longer eligible at this station. Choose a replacement.
              </small>
            )}
            <label>
              Assign investigating officer
              <select
                required
                value={officers.some((o) => String(o.id) === selected) ? selected : ''}
                onChange={(e) => select(e.target.value)}
                disabled={busy}
              >
                <option value="">Select a police officer</option>
                {officers.map((o) => (
                  <option key={o.id} value={String(o.id)}>
                    {o.name} · Officer #{o.id} · {o.workload} active
                  </option>
                ))}
              </select>
            </label>
            <button
              className="primary"
              disabled={
                busy ||
                !selected ||
                selected === current ||
                !officers.some((o) => String(o.id) === selected)
              }
            >
              <UserRoundCheck />{' '}
              {busy ? 'Saving…' : current ? 'Reassign officer' : 'Assign officer'}
            </button>
          </form>
        ))
      )}
      {!admin && me.user_role === 'POLICE' && !closed && (
        <small>
          {String(me.id) === current
            ? 'You are responsible for this investigation.'
            : 'You can review this station case. Its assigned officer manages the investigation.'}
        </small>
      )}
    </article>
  );
}
