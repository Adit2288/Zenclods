import React, { useContext, createContext, useState, useEffect } from 'react';
export const Context = createContext();
export const useApp = () => useContext(Context);
export const date = (s) =>
  new Date(s).toLocaleString('en-GB', {
    timeZone: 'Asia/Dhaka',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
export async function api(path, body, method = body ? 'POST' : 'GET', signal) {
  const form = body instanceof FormData;
  const r = await fetch('/api/' + path, {
    method,
    signal,
    headers: { 'X-Zenclods': '1', ...(!form && body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? (form ? body : JSON.stringify(body)) : undefined,
  });
  if (r.status === 401 && !path.startsWith('auth/')) window.dispatchEvent(new Event('signed-out'));
  const value = await r.text();
  let data;
  try {
    data = value ? JSON.parse(value) : null;
  } catch {
    throw Error('The server returned an unexpected response.');
  }
  if (!r.ok) throw Error(data?.error || 'Request failed (' + r.status + ').');
  return data;
}
export function useQuery(path, delay) {
  const { version, notify } = useApp();
  const [data, set] = useState(null);
  useEffect(() => {
    set(null);
  }, [path]);
  useEffect(() => {
    if (!path) return;
    let active = true,
      timer;
    const load = async () => {
      try {
        let r = await api(path);
        if (active) set(r);
      } catch (e) {
        if (active) notify(e.message);
      } finally {
        if (active && delay) timer = setTimeout(load, delay);
      }
    };
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [path, version, delay]);
  return data;
}
export function Form({ children, save, submit = 'Save', className = '', reset = true }) {
  const { notify, refresh } = useApp();
  const [busy, set] = useState(false);
  return (
    <form
      className={className}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        set(true);
        const f = e.currentTarget;
        try {
          const msg = await save(Object.fromEntries(new FormData(f)), f);
          if (reset) f.reset();
          refresh();
          if (typeof msg === 'string') notify(msg);
        } catch (ex) {
          notify(ex.message);
        } finally {
          set(false);
        }
      }}
    >
      {children}
      {submit && (
        <button disabled={busy} className="primary">
          {busy ? 'Working…' : submit}
        </button>
      )}
    </form>
  );
}
export function Input({ label, name, type = 'text', required = true, options, children, ...attrs }) {
  const props = { name, required, ...attrs };
  return (
    <label>
      {label || name}
      {options ? (
        <select {...props}>
          <option value="">{required ? 'Choose…' : 'All'}</option>
          {options.map((item) => (
            <option key={item.id ?? item} value={item.id ?? item}>
              {item.name ?? item}
            </option>
          ))}
        </select>
      ) : type === 'textarea' ? (
        <textarea rows="4" {...props} />
      ) : (
        <input type={type} {...props} />
      )}
      {children}
    </label>
  );
}
export function Empty({ rows, text = 'No records yet.' }) {
  return !rows ? <p>Loading…</p> : rows.length === 0 ? <div className="empty">{text}</div> : null;
}
export function Stats({ data }) {
  return (
    <div className="stats">
      {Object.entries(data).map(([k, v]) => (
        <article key={k}>
          <small>{k.replaceAll('_', ' ')}</small>
          <strong>{v ?? 0}</strong>
        </article>
      ))}
    </div>
  );
}
export function csv(name, rows) {
  if (!rows?.length) return;
  const values = [Object.keys(rows[0]), ...rows.map(Object.values)];
  const line = (v) => {
    let s = String(v ?? '');
    if (/^\s*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([values.map((row) => row.map(line).join(',')).join('\r\n')], { type: 'text/csv' }),
  );
  a.download = name + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
