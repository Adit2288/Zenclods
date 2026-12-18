import Guide from '../Prime';
import React, { useState, useEffect, useRef } from 'react';
import { Siren, Sparkles, ChartNoAxesCombined } from 'lucide-react';
import { Form, Input, useApp, useQuery, api, date, Stats, Empty, csv } from '../ui';
import { Geo, gps } from '../Reports';
const next = { OPEN: 'ACCEPTED', ACCEPTED: 'RESPONDING', RESPONDING: 'CLOSED' };
export function Monitor() {
  const { me, notify, go, page } = useApp();
  const items = useQuery(me.user_role === 'POLICE' ? 'alerts' : null, 6000);
  const open = items?.filter((a) => a.phase === 'OPEN') || [];
  const previous = useRef('');
  useEffect(() => {
    if (open.length && previous.current !== open[0].ref) {
      notify('New station SOS · ' + open[0].ref);
      previous.current = open[0].ref;
    }
  }, [items]);
  if (me.user_role === 'CITIZEN' && page !== 'SOS')
    return (
      <button className="danger" onClick={() => go('SOS')}>
        <Siren />
        SOS
      </button>
    );
  return open.length ? (
    <button className="danger" onClick={() => go('SOS')}>
      {open.length} SOS
    </button>
  ) : null;
}
function Safety() {
  const { me, notify, refresh, act, prime } = useApp(),
    citizen = me.user_role === 'CITIZEN';
  const rows = useQuery('alerts', 5000);
  const [id, select] = useState(() => me.user_role === 'CITIZEN' ? prime.focus || '' : ''),
    [pending, set] = useState(null),
    [busy, wait] = useState(false);
  useEffect(() => { prime.focus = null; }, [prime]);
  const item = rows?.find((r) => r.ref === id) || rows?.[0];
  const events = useQuery(item ? 'alerts/' + item.ref : null, 5000);
  async function send(b) {
    wait(true);
    try {
      const data = b || { ...(await gps()), landmark: 'Device location', key: crypto.randomUUID() };
      set(data);
      const result = await api('alerts', data);
      select(result.ref);
      set(null);
      refresh();
      notify(result.ref + ' · ' + result.phase);
    } catch (e) {
      notify('Alert not confirmed. ' + e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    function network() {
      if (pending) notify('Back online. Review your location and retry the unconfirmed alert.');
    }
    addEventListener('online', network);
    return () => removeEventListener('online', network);
  }, [pending]);
  return (
    <div className="split">
      <section>
        <h2>Station alerts</h2>
        <p>
          Project accounts only. This cannot reach public emergency services. An open alert does not mean
          help is on the way.
        </p>
        {citizen && !rows?.some((r) => next[r.phase]) && (
          <>
            <button className="danger" disabled={busy || !!pending} onClick={() => send()}>
              <Siren />
              Send location to station
            </button>
            {pending && (
              <article>
                Unconfirmed · {pending.lat}, {pending.lng}
                <button disabled={busy} onClick={() => send(pending)}>
                  Retry
                </button>
                <button disabled={busy} onClick={() => set(null)}>
                  Discard retry
                </button>
              </article>
            )}
            <details className="my-5">
              <summary>Send with a landmark instead</summary>
              <Form
                submit="Send to station"
                reset={false}
                save={(b) => {
                  if (!busy && !pending) return send({ ...b, key: crypto.randomUUID() });
                }}
              >
                <Input name="landmark" label="Landmark" />
                <Input name="lat" label="Latitude" type="number" step="any" />
                <Input name="lng" label="Longitude" type="number" step="any" />
              </Form>
            </details>
          </>
        )}
        <Empty rows={rows} />
        {rows?.map((a) => (
          <button key={a.ref} className="row" onClick={() => select(a.ref)}>
            <span>
              {a.landmark}
              <small>
                {a.ref} · {date(a.created_at)}
              </small>
            </span>
            <em>{a.phase}</em>
          </button>
        ))}
      </section>
      {item && (
        <section>
          <h2>{item.station}</h2>
          <p>
            {item.citizen} · {item.responder || 'No responder yet'}
          </p>
          <Geo points={[item]} />
          <p>
            {item.lat}, {item.lng} · {item.landmark}
          </p>
          {next[item.phase] && me.user_role !== 'ADMIN' && (
            <button
              className="primary"
              onClick={() =>
                act(
                  () =>
                    api(
                      'alerts/' + item.ref,
                      { phase: citizen ? 'CANCELLED' : next[item.phase] },
                      'PATCH',
                    ),
                  'Status updated.',
                )
              }
            >
              {citizen ? 'Cancel alert' : next[item.phase]}
            </button>
          )}
          {events?.map((e, i) => (
            <p key={i}>
              {date(e.happened_at)} · {e.phase}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
function Insights() {
  const { areas } = useApp(),
    r = useQuery('planning');
  return (
    <>
      <Stats data={r?.summary || {}} />
      <div className="split">
        <section>
          <h2>Report distribution</h2>
          <p>
            Estimate the station’s share of similar reported incidents across its district. This does not
            estimate an individual’s risk or predict whether a crime will occur.
          </p>
          <Form
            submit="Estimate share"
            reset={false}
            save={async (b) => 'Estimated share · ' + (await api('planning', b)).score + '%'}
          >
            <Input name="station" label="Station" options={areas.stations} />
            <Input name="target" type="datetime-local" label="Target time in Bangladesh" />
            <Input
              name="weather"
              label="Weather"
              options={['Unknown', 'Clear', 'Rain', 'Cloudy', 'Storm', 'Fog']}
            />
          </Form>
          <h3>Monthly crime reports</h3>
          <Empty rows={r?.history} />
          {r?.history.map((x) => (
            <div key={x.yr + '-' + x.mo} className="row">
              {x.mo}/{x.yr}
              <progress
                className="accent-violet-400"
                value={x.reports}
                max={Math.max(...r.history.map((y) => y.reports))}
              />
              {x.reports}
            </div>
          ))}
        </section>
        <section>
          <div className="line">
            <h2>Latest estimates</h2>
            <button onClick={() => csv('station-shares', r?.forecasts)}>CSV</button>
          </div>
          <Geo zones={r?.forecasts} />
          <Empty rows={r?.forecasts} />
          {r?.forecasts.map((x) => (
            <article key={x.id}>
              {x.station} · {x.score}%
              <small>
                {String(x.target_hour).replace('T', ' ')} · {x.weather} · {x.sample_size} district
                reports
              </small>
            </article>
          ))}
        </section>
      </div>
    </>
  );
}
export const pages = [
  ['SOS', Siren, Safety, ['CITIZEN', 'POLICE', 'ADMIN']],
  ['Zencolds Prime', Sparkles, Guide, ['CITIZEN']],
  ['National insights', ChartNoAxesCombined, Insights, ['ADMIN']],
];
