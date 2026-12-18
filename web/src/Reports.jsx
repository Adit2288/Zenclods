import React, { useState, useEffect, useRef } from 'react';
import { useApp, useQuery, Form, Input, api, date, Empty, csv } from './ui';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Plus } from 'lucide-react';
import CaseAssignment from './CaseAssignment';
export function Geo({ points = [], pick, zones = [] }) {
  const el = useRef(),
    map = useRef();
  useEffect(() => {
    let m = L.map(el.current, {
      zoomAnimation: false,
      fadeAnimation: false,
      inertia: false,
    }).setView([23.8, 90.4], pick ? 12 : 7);
    map.current = m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    if (pick) m.on('click', (e) => pick(e.latlng));
    return () => {
      m.stop();
      m.remove();
    };
  }, []);
  useEffect(() => {
    const m = map.current,
      g = L.layerGroup().addTo(m),
      bounds = [];
    for (let z of zones) {
      L.circle([z.lat, z.lng], { radius: 1200, color: '#c097ff', fillOpacity: 0.17 })
        .bindTooltip('Estimated share ' + z.score + '%')
        .addTo(g);
      bounds.push([z.lat, z.lng]);
    }
    for (let p of points) {
      if (p.lat == null || p.lng == null || p.lat === '' || p.lng === '') continue;
      const pos = [Number(p.lat), Number(p.lng)];
      if (!pos.every(Number.isFinite)) continue;
      bounds.push(pos);
      if (!pick)
        L.circleMarker(pos, {
          radius: 27,
          stroke: false,
          fillColor: '#fc5b74',
          fillOpacity: 0.16,
        }).addTo(g);
      const label = document.createElement('span');
      label.textContent = p.category || p.landmark || 'Selected location';
      L.circleMarker(pos, {
        radius: 6,
        color: '#fff',
        weight: 2,
        fillColor: pick ? '#764fee' : '#dc325b',
        fillOpacity: 1,
      })
        .bindTooltip(label)
        .addTo(g);
    }
    if (bounds.length)
      m.fitBounds(bounds, { animate: false, maxZoom: pick ? 15 : 13, padding: [30, 30] });
    return () => g.remove();
  }, [JSON.stringify([points, zones])]);
  return <div ref={el} style={{ height: 320, borderRadius: 16, zIndex: 0 }} />;
}
export function gps() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) {
      no(Error('Use a map pin or manual coordinates.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => no(Error('Location unavailable. Enter coordinates instead.')),
      { timeout: 10000, enableHighAccuracy: true },
    );
  });
}
export function Pin({ initial = {} }) {
  const [pos, set] = useState(initial),
    { act } = useApp();
  const pick = (p) => set({ lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) });
  return (
    <>
      <button type="button" onClick={() => act(async () => pick(await gps()))}>
        <MapPin />
        Use my location
      </button>
      <Geo points={[pos]} pick={pick} />
      <small>
        Tap the map to set a pin, or type coordinates. Routing uses the nearest configured station.
      </small>
      <div className="pair">
        {['lat', 'lng'].map((k) => (
          <Input
            key={k}
            name={k}
            label={k === 'lat' ? 'Latitude' : 'Longitude'}
            type="number"
            step="any"
            value={pos[k] ?? ''}
            onChange={(e) => set({ ...pos, [k]: e.target.value })}
          />
        ))}
      </div>
    </>
  );
}
export function Wizard({ steps, endpoint, done, initial = {} }) {
  const { notify, refresh } = useApp();
  const [step, move] = useState(0),
    [data, set] = useState(initial),
    [busy, wait] = useState(false),
    [file, attach] = useState(null);
  const labels = [...steps.map((s) => s[0]), 'Evidence', 'Review'];
  const last = step === 4;
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const b = { ...data, ...Object.fromEntries(new FormData(e.currentTarget)) };
    set(b);
    if (!last) {
      move(step + 1);
      return;
    }
    wait(true);
    try {
      const r = await api(endpoint, b);
      let msg = 'Submitted · ' + r.ref + (r.station ? ' · ' + r.station : '');
      if (file)
        try {
          await upload(r.ref, file);
        } catch {
          msg += ' · Attachment failed. Retry from the record.';
        }
      notify(msg);
      refresh();
      done(r.ref);
    } catch (err) {
      notify(err.message);
    } finally {
      wait(false);
    }
  };
  return (
    <section className="narrow">
      <div className="line">
        <em>Step {step + 1} / 5</em>
        <small>{labels[step]}</small>
      </div>
      <progress className="w-full accent-violet-400 mb-4" value={step + 1} max="5" />
      <form onSubmit={submit} key={step}>
        {step < 3 ? (
          steps[step][1](data)
        ) : last ? (
          <article>
            {Object.entries(data).map(([key, value]) => (
              <p key={key}>
                <small>{key.toUpperCase()}</small>
                {value}
              </p>
            ))}
            <p>{file?.name}</p>
          </article>
        ) : (
          <label>
            Optional evidence · PNG, JPEG or PDF up to 5 MB
            <input
              type="file"
              accept="image/png,image/jpeg,application/pdf"
              onChange={(e) => attach(e.target.files[0])}
            />
            {file?.name}
          </label>
        )}
        <div className="line">
          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              set({ ...data, ...Object.fromEntries(new FormData(e.target.form)) });
              step ? move(step - 1) : done(null);
            }}
          >
            {step ? 'Back' : 'Cancel'}
          </button>
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Saving…' : last ? 'Submit filing' : 'Continue'}
          </button>
        </div>
      </form>
    </section>
  );
}
async function upload(ref, file) {
  const body = new FormData();
  body.append('file', file);
  await api('filings/' + ref + '/files', body);
}
function Record({ id, Extra }) {
  const { me } = useApp(),
    path = 'filings/' + id;
  const r = useQuery(path, 20000);
  if (!r || r.ref !== id) return <p>Loading record…</p>;
  const next = r.phase === 'SUBMITTED' ? 'INVESTIGATING' : 'RESOLVED';
  const policeCase = r.kind === 'CR' || r.kind === 'GD';
  const manageStatus =
    policeCase &&
    r.officer_id != null &&
    (me.user_role === 'ADMIN' ||
      (me.user_role === 'POLICE' && String(me.id) === String(r.officer_id)));
  return (
    <section className="stack">
      <small>
        {id} · {r.phase}
      </small>
      <h2>{r.title}</h2>
      <p>{r.description}</p>
      {policeCase && <CaseAssignment key={r.ref} record={r} />}
      {Extra ? (
        <Extra record={r} />
      ) : (
        <>
          <small>
            {r.category} · {r.landmark} · {String(r.occurred_at).replace('T', ' ')}
          </small>
          <Geo points={[r]} />
        </>
      )}
      <h3>Evidence</h3>
      {r.files.map((f) => (
        <a key={f.id} href={'/api/' + path + '/files/' + f.id}>
          Download #{f.id} · {f.mime}
        </a>
      ))}
      <Form
        submit="Attach file"
        save={async (b) => {
          await upload(id, b.file);
          return 'Evidence saved.';
        }}
      >
        <Input
          name="file"
          label="PNG, JPEG or PDF · up to 5 MB"
          type="file"
          accept="image/png,image/jpeg,application/pdf"
        />
      </Form>
      <h3>Updates</h3>
      {r.notes.map((n) => (
        <article key={n.id}>
          <small>
            {n.name} · {date(n.created_at)} · {n.phase}
          </small>
          {n.message}
        </article>
      ))}
      {r.phase !== 'RESOLVED' && (
        <Form
          submit="Post update"
          save={async (b) => {
            await api(path + '/notes', b);
            return 'Message posted.';
          }}
        >
          {manageStatus && (
            <Input
              key={r.phase}
              name="phase"
              label="Case status"
              defaultValue={r.phase}
              options={[r.phase, next]}
            />
          )}
          <Input name="message" label="Message" maxLength={1500} type="textarea" />
        </Form>
      )}
    </section>
  );
}
export function Queue({ consumer = false, Editor, Extra }) {
  const { me, prime } = useApp(),
    rows = useQuery('filings?consumer=' + consumer, 20000);
  const [id, set] = useState(() => me.user_role === 'CITIZEN' ? prime.focus : null),
    [q, search] = useState(''),
    [assigned, showAssigned] = useState(!consumer && me.user_role === 'POLICE');
  const draft = prime.focus ? null : prime.draft ? JSON.stringify(prime.draft) : sessionStorage.getItem(consumer ? 'draftDN' : 'draftCR');
  const [writing, write] = useState(Boolean(draft)),
    [initial] = useState(() => JSON.parse(draft || '{}'));
  useEffect(() => {
    prime.draft = null;
    prime.focus = null;
    sessionStorage.removeItem(consumer ? 'draftDN' : 'draftCR');
  }, []);
  if (writing && me.user_role === 'CITIZEN')
    return (
      <Editor
        initial={initial}
        done={(ref) => {
          set(ref);
          write(false);
          search('');
        }}
      />
    );
  return (
    <>
      <div className="line">
        <h2>{consumer ? 'Consumer complaints' : 'Crime reports & general diaries'}</h2>
        {me.user_role === 'CITIZEN' && (
          <button className="primary" onClick={() => write(true)}>
            <Plus />
            New filing
          </button>
        )}
        {me.user_role === 'ADMIN' && (
          <button onClick={() => csv(consumer ? 'complaints' : 'cases', rows)}>Export CSV</button>
        )}
      </div>
      <div className="split">
        <section>
          <Input
            label="Search by tracking ID, title or status"
            name="search"
            type="search"
            required={false}
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {!consumer && me.user_role === 'POLICE' && (
            <div className="case-queue-tabs" role="group" aria-label="Police case queue">
              <button
                aria-pressed={assigned}
                onClick={() => {
                  showAssigned(true);
                  set(undefined);
                }}
              >
                My cases
              </button>
              <button aria-pressed={!assigned} onClick={() => showAssigned(false)}>
                Station queue
              </button>
            </div>
          )}
          <Empty
            rows={rows?.filter(
              (r) =>
                (!assigned || String(r.officer_id) === String(me.id)) &&
                (r.title + r.ref + r.phase).toLowerCase().includes(q.toLowerCase()),
            )}
          />
          {rows
            ?.filter((r) => !assigned || String(r.officer_id) === String(me.id))
            .filter((r) => (r.title + r.ref + r.phase).toLowerCase().includes(q.toLowerCase()))
            .map((r) => (
              <button className="row" key={r.ref} onClick={() => set(r.ref)}>
                <span>
                  <small>{r.ref}</small>
                  {r.title}
                  <small>
                    {r.station || r.district} · {r.officer || 'Awaiting assignment'}
                  </small>
                </span>
                <em>{r.phase}</em>
              </button>
            ))}
        </section>
        {id ? (
          <Record key={id} id={id} Extra={Extra} />
        ) : (
          <section>
            <p>Open a record for details, files and updates.</p>
          </section>
        )}
      </div>
    </>
  );
}
