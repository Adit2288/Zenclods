import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { CrimeCase, CrimeIntelReport, SosAlert, Thana } from '../shared/types';

interface CrimeHeatmapProps {
  cases: CrimeCase[];
  thanas?: Thana[];
  sosAlerts?: SosAlert[];
  intelReports?: CrimeIntelReport[];
  showRiskZones?: boolean;
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  interactivePin?: {
    lat: number;
    lng: number;
    onSelect: (lat: number, lng: number) => void;
  };
}

function buildSafePopupElement(lines: Array<{ label?: string; text: string; strong?: boolean }>) {
  const container = document.createElement('div');
  container.style.fontFamily = 'DM Sans, sans-serif';
  container.style.fontSize = '12px';
  container.style.lineHeight = '1.45';
  container.style.minWidth = '180px';

  for (const line of lines) {
    const row = document.createElement('div');
    if (line.strong) {
      row.style.fontWeight = '600';
      row.style.color = '#ffffff';
      row.style.marginBottom = '3px';
    } else {
      row.style.color = '#a3a3a3';
    }
    row.textContent = line.label ? `${line.label}: ${line.text}` : line.text;
    container.appendChild(row);
  }
  return container;
}

export function CrimeHeatmap({
  cases,
  thanas = [],
  sosAlerts = [],
  intelReports = [],
  showRiskZones = true,
  center = [23.8103, 90.4125],
  zoom = 11,
  heightClass = 'h-[380px]',
  interactivePin,
}: CrimeHeatmapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pinCallbackRef = useRef(interactivePin?.onSelect);
  pinCallbackRef.current = interactivePin?.onSelect;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (pinCallbackRef.current) {
        pinCallbackRef.current(
          Math.round(e.latlng.lat * 10000) / 10000,
          Math.round(e.latlng.lng * 10000) / 10000,
        );
      }
    });

    // Ensure tiles size correctly inside animated tabs
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 260);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. AI Risk Zone Halos (color-coded by risk severity)
    if (showRiskZones && intelReports.length > 0) {
      const seenThanas = new Set<string>();
      for (const rep of intelReports) {
        if (seenThanas.has(rep.thanaId)) continue;
        seenThanas.add(rep.thanaId);
        const thana = thanas.find((t) => t.id === rep.thanaId);
        if (!thana) continue;

        const radiusMeters = 750 + rep.probabilityScore * 14;
        const zoneColor =
          rep.riskLevel === 'Critical'
            ? '#DC2626'
            : rep.riskLevel === 'High'
              ? '#F97316'
              : rep.riskLevel === 'Medium'
                ? '#EAB308'
                : '#16A34A';

        const ring = L.circle([thana.lat, thana.lng], {
          radius: radiusMeters,
          color: zoneColor,
          weight: 2,
          dashArray: '6 5',
          fillColor: zoneColor,
          fillOpacity: 0.2,
        });
        ring.bindPopup(
          buildSafePopupElement([
            { text: `AI Risk Zone · ${thana.name}`, strong: true },
            { label: 'Risk Level', text: `${rep.riskLevel} (${rep.probabilityScore}%)` },
            { label: 'Window', text: `${rep.dayOfWeek} · ${rep.timeSlot}` },
            { label: 'Weather', text: rep.weather },
          ]),
        );
        ring.addTo(group);
      }
    }

    // 2. Colorful heat-density halos + color-coded markers for each crime/GD case
    for (const item of cases) {
      const isCrime = item.type === 'CRIME';
      const heatColor = isCrime ? '#F97316' : '#3B82F6';
      const markerFill = isCrime ? '#EF4444' : '#0EA5E9';

      // Multi-stop radial heat effect
      L.circle([item.lat, item.lng], {
        radius: isCrime ? 560 : 280,
        stroke: false,
        fillColor: heatColor,
        fillOpacity: isCrime ? 0.22 : 0.14,
      }).addTo(group);

      if (isCrime) {
        L.circle([item.lat, item.lng], {
          radius: 260,
          stroke: false,
          fillColor: '#DC2626',
          fillOpacity: 0.28,
        }).addTo(group);
      }

      const dot = L.circleMarker([item.lat, item.lng], {
        radius: isCrime ? 7 : 5.5,
        color: '#FFFFFF',
        weight: 2,
        fillColor: markerFill,
        fillOpacity: 1,
      });

      dot.bindPopup(
        buildSafePopupElement([
          { text: `${item.id} · ${item.category}`, strong: true },
          { text: item.title },
          { label: 'Station', text: item.policeStationName },
          { label: 'Status', text: `${item.status} · ${item.incidentDate} ${item.incidentTime}` },
        ]),
      );
      dot.addTo(group);
    }

    // 3. Active Emergency SOS rings (high-visibility crimson + gold)
    for (const sos of sosAlerts) {
      if (sos.status === 'Cancelled' || sos.status === 'Resolved') continue;
      L.circle([sos.lat, sos.lng], {
        radius: 620,
        color: '#EF4444',
        weight: 2.5,
        fillColor: '#FACC15',
        fillOpacity: 0.28,
      }).addTo(group);

      const marker = L.circleMarker([sos.lat, sos.lng], {
        radius: 9,
        color: '#FACC15',
        weight: 3,
        fillColor: '#DC2626',
        fillOpacity: 1,
      });
      marker.bindPopup(
        buildSafePopupElement([
          { text: `EMERGENCY SOS · ${sos.id}`, strong: true },
          { label: 'Citizen', text: sos.citizenName },
          { label: 'Landmark', text: sos.landmark },
          { label: 'Status', text: sos.status },
        ]),
      );
      marker.addTo(group);
    }

    // 4. Interactive selected pin (emerald location pin for Crime Report Step 2)
    if (interactivePin) {
      const pin = L.circleMarker([interactivePin.lat, interactivePin.lng], {
        radius: 9,
        color: '#FFFFFF',
        weight: 3,
        fillColor: '#10B981',
        fillOpacity: 1,
      });
      pin.bindPopup(
        buildSafePopupElement([
          { text: 'Selected Incident Location', strong: true },
          { text: `${interactivePin.lat.toFixed(4)}, ${interactivePin.lng.toFixed(4)}` },
        ]),
      );
      pin.addTo(group);
      map.panTo([interactivePin.lat, interactivePin.lng], { animate: true });
    }
  }, [cases, thanas, sosAlerts, intelReports, showRiskZones, interactivePin?.lat, interactivePin?.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || interactivePin) return;
    map.setView(center, zoom, { animate: true });
  }, [center[0], center[1], zoom]);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-[#1F1F1F] bg-[#0f172a] ${heightClass}`}
      data-testid="crime-heatmap"
    >
      <div ref={containerRef} className="sentinel-mono-map h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-3 rounded-lg border border-[#262626] bg-black/88 px-3 py-1.5 text-[11px] text-[#E5E5E5] backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" /> Crime Report
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#0EA5E9]" /> GD Filing
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-[#FACC15] bg-[#DC2626]" /> SOS Beacon
        </span>
        {showRiskZones && (
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-dashed border-[#F97316] bg-[#F97316]/30" /> AI Risk Zone
          </span>
        )}
      </div>
    </div>
  );
}
