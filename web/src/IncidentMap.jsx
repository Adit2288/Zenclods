import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Download,
  SlidersHorizontal,
  RotateCcw,
  RefreshCw,
  MapPin,
  Layers,
  Maximize,
  Minimize,
  LocateFixed,
  Plus,
  Minus,
} from 'lucide-react';
import { api, csv, useApp } from './ui';
import './incident-map.css';

const colors = {
  Theft: '#7043cf',
  Assault: '#cf234f',
  Harassment: '#b62a98',
  Cybercrime: '#294cc4',
  Fraud: '#b4540b',
  'Lost property': '#007d73',
  Traffic: '#067bad',
  Other: '#475569',
};
export const categories = Object.keys(colors);
const levels = [
  { min: 1, label: '1', color: '#2464d2' },
  { min: 2, label: '2–4', color: '#008276' },
  { min: 5, label: '5–9', color: '#c05605' },
  { min: 10, label: '10+', color: '#d22148' },
];
const defaults = { district: '', station: '', category: '', from: '', to: '' };
const home = [23.78, 90.4];

function Select({ label, value, options, change }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        <option value="">
          All {label === 'Category' ? 'categories' : label.toLowerCase() + 's'}
        </option>
        {options.map((o) => (
          <option key={o.id ?? o} value={o.id ?? o}>
            {o.name ?? o}
          </option>
        ))}
      </select>
    </label>
  );
}

function Tool({ label, children, ...props }) {
  return (
    <button type="button" title={label} aria-label={label} {...props}>
      {children}
    </button>
  );
}

function fit(map, points) {
  if (!points.length) map.setView(home, 7, { animate: false });
  else
    map.fitBounds(
      points.map((p) => [p.lat, p.lng]),
      {
        animate: false,
        maxZoom: 14,
        paddingTopLeft: [42, 80],
        paddingBottomRight: [80, map.getSize().x < 600 ? 112 : 85],
      },
    );
}

// Group on the projected world grid so panning cannot change the counts.
// Marker mode groups only identical coordinates. No other fields are sent to tile servers.
function groupPoints(map, points, density) {
  const groups = new Map();
  for (const p of points) {
    const xy = map.project([p.lat, p.lng]);
    const key = density ? Math.floor(xy.x / 64) + ':' + Math.floor(xy.y / 64) : p.lat + ':' + p.lng;
    if (!groups.has(key)) groups.set(key, { rows: [], x: 0, y: 0 });
    const group = groups.get(key);
    group.rows.push(p);
    group.x += xy.x;
    group.y += xy.y;
  }
  return groups;
}

function popup(rows) {
  const list = document.createElement('div');
  list.className = 'incident-list';
  const heading = document.createElement('strong');
  heading.textContent = rows.length === 1 ? rows[0].category : rows.length + ' incidents';
  list.append(heading);
  for (const p of rows) {
    const item = document.createElement('div');
    const details = document.createElement('b');
    details.textContent = [
      rows.length > 1 && p.category,
      p.kind === 'GD' ? 'General diary' : 'Crime report',
      p.phase?.toLowerCase().replaceAll('_', ' '),
    ]
      .filter(Boolean)
      .join(' · ');
    const stamp = String(p.occurred_at || '')
      .slice(0, 16)
      .replace('T', ' ');
    item.append(details, document.createTextNode([p.station, stamp].filter(Boolean).join(' · ')));
    list.append(item);
  }
  return list;
}

function plot(map, layer, points, density) {
  layer.clearLayers();
  const visible = map.getBounds().pad(0.3);
  for (const { rows, x, y } of groupPoints(map, points, density).values()) {
    const n = rows.length;
    const center = map.unproject([x / n, y / n]);
    if (!visible.contains(center)) continue;
    const level = levels.findLastIndex((l) => n >= l.min);
    const color = density
      ? levels[level].color
      : n > 1
        ? '#493b94'
        : colors[rows[0].category] || colors.Other;
    const size = density ? 30 + level * 8 : n > 1 ? 34 : 26;
    const node = document.createElement('span');
    node.className = density ? 'density-spot' : n > 1 ? 'multi-spot' : 'incident-spot';
    node.style.setProperty('--tone', color);
    if (density || n > 1) node.textContent = String(n);
    const label = n === 1 ? rows[0].category + ' · ' + rows[0].station : n + ' incidents';
    const icon = L.divIcon({
      html: node,
      className: 'report-marker',
      iconSize: [size, size],
      popupAnchor: [0, -size / 2],
    });
    const marker = L.marker(center, { icon, title: label, riseOnHover: true }).addTo(layer);
    marker.getElement().setAttribute('aria-label', label);
    marker.bindPopup(() => popup(rows), { maxWidth: 225, minWidth: 150, autoPanPadding: [24, 60] });
  }
}

function ReportMap({ points, density, setDensity }) {
  const container = useRef(),
    canvas = useRef(),
    map = useRef(),
    tiles = useRef();
  const [offline, setOffline] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const m = L.map(canvas.current, {
      zoomControl: false,
      zoomAnimation: false,
      minZoom: 3,
      maxZoom: 19,
    });
    map.current = m;
    const base = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });
    tiles.current = base;
    base
      .on('tileerror', () => setOffline(true))
      .on('load', () => {
        setOffline(!!canvas.current?.querySelector('.leaflet-tile:not(.leaflet-tile-loaded)'));
      })
      .addTo(m);

    const sync = () => setExpanded(document.fullscreenElement === container.current);
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      base.off('tileerror').off('load');
      m.remove();
    };
  }, []);
  useEffect(() => {
    const m = map.current;
    fit(m, points);
    let previous = m.getSize();
    const resize = new ResizeObserver(() => {
      m.invalidateSize({ animate: false, pan: true });
      const size = m.getSize();
      if (size.x < previous.x - 24 || size.y < previous.y - 80) fit(m, points);
      previous = size;
    });
    resize.observe(canvas.current);
    return () => resize.disconnect();
  }, [points]);
  useEffect(() => {
    const m = map.current,
      layer = L.layerGroup().addTo(m);
    let lastZoom, region;
    const draw = () => {
      if (lastZoom === m.getZoom() && region?.contains(m.getBounds())) return;
      lastZoom = m.getZoom();
      region = m.getBounds().pad(0.25);
      plot(m, layer, points, density);
    };
    draw();
    m.on('moveend resize', draw);
    return () => {
      m.off('moveend resize', draw);
      layer.remove();
    };
  }, [points, density]);
  const { notify } = useApp();
  async function fullscreen() {
    try {
      if (expanded) await document.exitFullscreen();
      else await container.current.requestFullscreen();
    } catch {
      notify('Full screen is unavailable in this browser.');
    }
  }
  return (
    <div className="incident-frame" ref={container}>
      <div
        className="incident-canvas"
        ref={canvas}
        role="region"
        aria-label="Map of reported incidents"
      />
      <div className="map-modes" role="group" aria-label="Map view">
        <button aria-pressed={!density} onClick={() => setDensity(false)}>
          <MapPin />
          Pins
        </button>
        <button aria-pressed={density} onClick={() => setDensity(true)}>
          <Layers />
          Density
        </button>
      </div>
      <div className="map-tools">
        {document.fullscreenEnabled && (
          <Tool label={expanded ? 'Exit full screen' : 'Full screen'} onClick={fullscreen}>
            {expanded ? <Minimize /> : <Maximize />}
          </Tool>
        )}
        <Tool label="Fit all incidents" onClick={() => fit(map.current, points)}>
          <LocateFixed />
        </Tool>
        <div>
          <Tool label="Zoom in" onClick={() => map.current.zoomIn()}>
            <Plus />
          </Tool>
          <Tool label="Zoom out" onClick={() => map.current.zoomOut()}>
            <Minus />
          </Tool>
        </div>
      </div>
      {offline && (
        <button
          className="map-retry"
          onClick={() => {
            setOffline(false);
            tiles.current.redraw();
          }}
        >
          Map tiles unavailable · Retry
        </button>
      )}
      {!points.length && <div className="map-empty">No incidents match this view.</div>}
      {density && points.length > 0 && (
        <div className="map-key">
          <strong>Reports per group</strong>
          {levels.map((l) => (
            <span key={l.min}>
              <i style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function IncidentMap() {
  const { areas, me, version } = useApp();
  const [filters, change] = useState(defaults);
  const [open, toggle] = useState(false);
  const [density, setDensity] = useState(false);
  const [retry, reload] = useState(0);
  const [result, setResult] = useState(null);
  const [error, fail] = useState('');
  const admin = me.user_role === 'ADMIN';
  const stations = areas.stations.filter(
    (s) => !filters.district || String(s.district_id) === filters.district,
  );
  const entries = Object.entries(filters).filter(([, v]) => v);
  const query = new URLSearchParams(entries).toString();
  const invalid = Boolean(filters.from && filters.to && filters.from > filters.to);
  const key = JSON.stringify([query, retry, version]);
  const pending = !invalid && result?.key !== key;
  useEffect(() => {
    if (invalid) return;
    let active = true;
    const timer = setTimeout(
      async () => {
        try {
          const data = await api('incidents/map?' + query);
          if (active) {
            fail('');
            setResult({ key, data });
          }
        } catch (e) {
          if (active) {
            fail(e.message);
            setResult((previous) => ({ key, data: previous?.data }));
          }
        }
      },
      query ? 200 : 0,
    );
    return () => {
      clearTimeout(timer);
      active = false;
    };
  }, [key, invalid, query]);
  const data = result?.data;
  const count = data?.points.length ?? 0;
  const blocked = invalid || pending || !!error;
  const update = (k, v) =>
    change((old) => ({ ...old, [k]: v, ...(k === 'district' ? { station: '' } : {}) }));
  return (
    <div className="incident-view">
      <div className="incident-top">
        <div className="incident-title">
          <h2>Incident map</h2>
          <span aria-live="polite">
            {pending
              ? 'Updating…'
              : invalid
                ? 'Invalid dates'
                : error
                  ? 'Update failed'
                  : count + ' ' + (count === 1 ? 'report' : 'reports')}
          </span>
        </div>
        <div className="incident-actions">
          <button className="filter-toggle" aria-expanded={open} onClick={() => toggle(!open)}>
            <SlidersHorizontal /> Filters{entries.length ? ' (' + entries.length + ')' : ''}
          </button>
          <Tool
            label="Refresh reports"
            disabled={!!invalid || pending}
            onClick={() => reload((r) => r + 1)}
          >
            <RefreshCw />
          </Tool>
          <button
            className="export-map"
            aria-label="Export CSV"
            disabled={!count || !!blocked}
            onClick={() => csv('incidents', data.points)}
          >
            <Download />
            <span>Export CSV</span>
          </button>
        </div>
      </div>
      <div className={'incident-filters' + (open ? ' is-open' : '') + (admin ? '' : ' officer')}>
        {admin && (
          <>
            <Select
              label="District"
              options={areas.districts}
              value={filters.district}
              change={(v) => update('district', v)}
            />
            <Select
              label="Station"
              options={stations}
              value={filters.station}
              change={(v) => update('station', v)}
            />
          </>
        )}
        <Select
          label="Category"
          options={categories}
          value={filters.category}
          change={(v) => update('category', v)}
        />
        {['from', 'to'].map((k) => (
          <label key={k}>
            {k === 'from' ? 'From' : 'To'}
            <input
              type="date"
              value={filters[k]}
              aria-invalid={!!invalid}
              onChange={(e) => update(k, e.target.value)}
            />
          </label>
        ))}
        <button disabled={!query} onClick={() => change(defaults)}>
          <RotateCcw />
          Reset
        </button>
      </div>
      {invalid ? (
        <div className="incident-warning" role="alert">
          The end date must be on or after the start date. {data && 'Showing previous results.'}
        </div>
      ) : (
        error &&
        !pending && (
          <div className="incident-warning" role="alert">
            {error} {data ? 'Showing previous results. ' : ''}
            <button onClick={() => reload((r) => r + 1)}>Retry</button>
          </div>
        )
      )}
      {data ? (
        <>
          <ReportMap points={data.points} density={density} setDensity={setDensity} />
          {count > 0 && (
            <div className="category-band">
              {data.counts.map(({ category, total }) => (
                <button
                  key={category}
                  aria-pressed={category === filters.category}
                  onClick={() => update('category', category === filters.category ? '' : category)}
                >
                  <i style={{ background: colors[category] || colors.Other }} />
                  {category} <b>{total}</b>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        pending && <div className="incident-loading">Loading reports…</div>
      )}
    </div>
  );
}
