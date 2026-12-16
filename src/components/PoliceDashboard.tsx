import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Radio, Search, Send } from 'lucide-react';
import { api } from '../lib/api';
import type {
  CaseStatus,
  CrimeCase,
  CrimeIntelReport,
  SosAlert,
  SosStatus,
  Thana,
  User,
} from '../shared/types';
import { CrimeHeatmap } from './CrimeHeatmap';
import { EmptyState, KpiCard, ModalSheet, MonoBarChart } from './MonochromePrimitives';

export type PoliceTab = 'cases' | 'sos' | 'heatmap';

interface PoliceDashboardProps {
  user: User;
  thana: Thana | undefined;
  thanas: Thana[];
  activeTab: PoliceTab;
  cases: CrimeCase[];
  sosAlerts: SosAlert[];
  intelReports: CrimeIntelReport[];
  onRefresh: () => Promise<void>;
}

export function PoliceDashboard({
  thana,
  thanas,
  activeTab,
  cases,
  sosAlerts,
  intelReports,
  onRefresh,
}: PoliceDashboardProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | CaseStatus>('ALL');
  const [search, setSearch] = useState('');
  const [selectedCase, setSelectedCase] = useState<CrimeCase | null>(null);
  const [nextStatus, setNextStatus] = useState<CaseStatus>('Under Investigation');
  const [updateMsg, setUpdateMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const activeSosList = useMemo(
    () => sosAlerts.filter((s) => ['Active', 'Accepted', 'Dispatched'].includes(s.status)),
    [sosAlerts],
  );

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.id.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.citizenName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cases, statusFilter, search]);

  const categoryChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of cases) {
      counts[c.category] = (counts[c.category] ?? 0) + 1;
    }
    return Object.entries(counts)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [cases]);

  const openCaseDrawer = (c: CrimeCase) => {
    setSelectedCase(c);
    setNextStatus(c.status);
    setUpdateMsg('');
  };

  const handleSaveCaseUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase) return;
    setBusy(true);
    try {
      const res = await api.updateCase(selectedCase.id, {
        status: nextStatus,
        message: updateMsg.trim() || `Case status updated to ${nextStatus}.`,
      });
      setSelectedCase(res.case);
      setUpdateMsg('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSosAction = async (id: string, status: SosStatus) => {
    setBusy(true);
    try {
      await api.updateSos(id, status);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          index={0}
          label="Assigned Thana Cases"
          value={cases.length}
          detail={thana?.name ?? 'Thana Jurisdiction'}
        />
        <KpiCard
          index={1}
          label="Pending Intake"
          value={cases.filter((c) => c.status === 'Pending').length}
          detail="Awaiting officer review"
        />
        <KpiCard
          index={2}
          label="Under Investigation"
          value={cases.filter((c) => c.status === 'Under Investigation').length}
          detail="Active detective files"
        />
        <KpiCard
          index={3}
          label="Live SOS Beacons"
          value={activeSosList.length}
          detail={`${sosAlerts.length} total station alerts`}
        />
      </div>

      {/* Live Incoming SOS Strip on Cases tab if active */}
      {activeTab === 'cases' && activeSosList.length > 0 && (
        <div className="rounded-2xl border border-white/40 bg-[#0A0A0A] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Radio className="h-5 w-5 text-white" />
              <div>
                <p className="text-sm font-bold text-white">
                  Incoming Emergency SOS ({activeSosList.length} Active)
                </p>
                <p className="text-xs text-[#A3A3A3]">
                  {activeSosList[0].id} · {activeSosList[0].citizenName} at{' '}
                  {activeSosList[0].landmark}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeSosList[0].status === 'Active' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSosAction(activeSosList[0].id, 'Accepted')}
                  className="rounded-lg border border-white px-3.5 py-2 text-xs font-semibold text-white hover:bg-white hover:text-black"
                >
                  Accept Alert
                </button>
              )}
              {activeSosList[0].status !== 'Dispatched' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSosAction(activeSosList[0].id, 'Dispatched')}
                  className="rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
                >
                  Dispatch Patrol Unit
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSosAction(activeSosList[0].id, 'Resolved')}
                className="rounded-lg border border-[#333333] px-3.5 py-2 text-xs font-medium text-[#D4D4D4] hover:border-white hover:text-white"
              >
                Resolve
              </button>
            </div>
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        {activeTab === 'cases' && (
          <motion.div
            key="police-cases"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="relative max-w-sm flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#737373]" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Case ID, title, citizen..."
                  aria-label="Search Thana cases"
                  className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] py-2 pr-3 pl-9 text-xs text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-1">
                {(['ALL', 'Pending', 'Under Investigation', 'Resolved'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white text-black'
                        : 'text-[#A3A3A3] hover:text-white'
                    }`}
                  >
                    {st === 'ALL' ? 'All Cases' : st}
                  </button>
                ))}
              </div>
            </div>

            {filteredCases.length === 0 ? (
              <EmptyState
                title="No cases match your filter"
                description="Assigned Crime Reports and GD filings for this Thana will appear here."
              />
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#1F1F1F] text-[#737373]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Case ID</th>
                        <th className="px-4 py-3 font-medium">Incident</th>
                        <th className="px-4 py-3 font-medium">Citizen</th>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A1A1A]">
                      {filteredCases.map((c) => (
                        <tr key={c.id} className="transition-colors hover:bg-[#111111]">
                          <td className="px-4 py-3.5 font-mono text-white whitespace-nowrap">
                            {c.id}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-medium text-white">{c.title}</p>
                            <p className="mt-0.5 text-[11px] text-[#737373]">
                              {c.type} · {c.category} · {c.landmark}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-[#D4D4D4] whitespace-nowrap">
                            {c.citizenName}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[#A3A3A3] whitespace-nowrap">
                            {c.incidentDate}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-white whitespace-nowrap">
                            {c.status}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openCaseDrawer(c)}
                              className="rounded-lg border border-[#262626] px-3 py-1.5 text-xs font-medium text-white hover:border-white"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {activeTab === 'sos' && (
          <motion.div
            key="police-sos"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div>
              <h2 className="text-lg font-semibold text-white">Emergency SOS Dispatch Panel</h2>
              <p className="text-xs text-[#737373]">
                Live location-routed citizen SOS beacons assigned to {thana?.name}.
              </p>
            </div>

            {sosAlerts.length === 0 ? (
              <EmptyState
                title="No SOS alerts for this Thana"
                description="Incoming citizen Emergency SOS requests routed to your station will appear here immediately."
              />
            ) : (
              <div className="space-y-3">
                {sosAlerts.map((sos) => (
                  <div
                    key={sos.id}
                    className={`rounded-2xl border bg-[#0A0A0A] p-5 ${
                      ['Active', 'Accepted', 'Dispatched'].includes(sos.status)
                        ? 'border-white/50'
                        : 'border-[#1F1F1F]'
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div>
                        <p className="font-mono text-xs text-[#A3A3A3]">
                          {sos.id} · {sos.status} · {sos.createdAt.slice(0, 16).replace('T', ' ')}
                        </p>
                        <h3 className="mt-1 text-base font-semibold text-white">
                          {sos.citizenName} · {sos.landmark}
                        </h3>
                        <p className="mt-1 text-xs text-[#D4D4D4]">{sos.note}</p>
                        <p className="mt-1 font-mono text-[11px] text-[#737373]">
                          Coords: {sos.lat.toFixed(4)}, {sos.lng.toFixed(4)} · Phone:{' '}
                          {sos.citizenPhone || 'N/A'}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        {sos.status === 'Active' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSosAction(sos.id, 'Accepted')}
                            className="rounded-lg border border-white px-3.5 py-2 text-xs font-semibold text-white hover:bg-white hover:text-black"
                          >
                            Accept
                          </button>
                        )}
                        {['Active', 'Accepted'].includes(sos.status) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSosAction(sos.id, 'Dispatched')}
                            className="rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
                          >
                            Dispatch Unit
                          </button>
                        )}
                        {['Active', 'Accepted', 'Dispatched'].includes(sos.status) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSosAction(sos.id, 'Resolved')}
                            className="rounded-lg border border-[#333333] px-3.5 py-2 text-xs font-medium text-[#D4D4D4] hover:border-white hover:text-white"
                          >
                            Mark Resolved
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {activeTab === 'heatmap' && (
          <motion.div
            key="police-heatmap"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            <div className="space-y-3 lg:col-span-8">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  {thana?.name} Crime Heatmap
                </h2>
                <p className="text-xs text-[#737373]">
                  Interactive full-color OpenStreetMap visualization of assigned incidents, live SOS
                  beacons, and AI-assessed risk zones.
                </p>
              </div>
              <CrimeHeatmap
                cases={cases}
                thanas={thanas}
                sosAlerts={sosAlerts}
                intelReports={intelReports.filter((r) => r.thanaId === thana?.id)}
                center={thana ? [thana.lat, thana.lng] : [23.7925, 90.4078]}
                zoom={13}
                heightClass="h-[430px]"
              />
            </div>
            <div className="lg:col-span-4">
              <MonoBarChart
                title="Thana Category Breakdown"
                subtitle={thana?.stationCode}
                data={categoryChartData}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Case Investigation & Citizen Communication Drawer */}
      <ModalSheet
        open={selectedCase !== null}
        onClose={() => setSelectedCase(null)}
        title={selectedCase?.id ?? 'Case File'}
        subtitle={selectedCase ? `${selectedCase.category} · ${selectedCase.landmark}` : undefined}
        maxWidthClass="max-w-xl"
      >
        {selectedCase && (
          <div className="space-y-5 text-xs">
            <div className="space-y-1.5 border-b border-[#1F1F1F] pb-4">
              <p className="text-sm font-semibold text-white">{selectedCase.title}</p>
              <p className="leading-relaxed text-[#D4D4D4]">{selectedCase.description}</p>
              <p className="font-mono text-[#8A8A8A]">
                Citizen: {selectedCase.citizenName} · {selectedCase.incidentDate}{' '}
                {selectedCase.incidentTime}
              </p>
            </div>

            {selectedCase.evidence.length > 0 && (
              <div>
                <p className="mb-2 font-semibold text-white">Uploaded Evidence</p>
                <div className="grid grid-cols-2 gap-2">
                  {selectedCase.evidence.map((ev) => (
                    <div key={ev.id} className="rounded-lg border border-[#262626] bg-black p-2">
                      {ev.mimeType.startsWith('image/') ? (
                        <img
                          src={ev.dataUrl}
                          alt={ev.name}
                          className="h-24 w-full rounded object-cover grayscale"
                        />
                      ) : (
                        <div className="flex h-24 items-center justify-center gap-1.5 text-[#A3A3A3]">
                          <FileText className="h-4 w-4" /> {ev.name}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSaveCaseUpdate} className="space-y-3 rounded-xl border border-[#262626] bg-black p-4">
              <div>
                <label htmlFor="police-case-status" className="block font-medium text-[#D4D4D4]">
                  Case Status
                </label>
                <select
                  id="police-case-status"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as CaseStatus)}
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  <option value="Pending">Pending</option>
                  <option value="Under Investigation">Under Investigation</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>
              <div>
                <label htmlFor="police-update-note" className="block font-medium text-[#D4D4D4]">
                  Investigation Update for Citizen
                </label>
                <textarea
                  id="police-update-note"
                  rows={3}
                  value={updateMsg}
                  onChange={(e) => setUpdateMsg(e.target.value)}
                  placeholder="Enter patrol findings, GD entry number, or instructions for the citizen..."
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {busy ? 'Saving...' : 'Save Status & Notify Citizen'}
              </button>
            </form>

            {selectedCase.updates.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-white">Case Log History</p>
                {selectedCase.updates.map((upd) => (
                  <div key={upd.id} className="rounded-lg border border-[#1F1F1F] bg-black p-3">
                    <div className="flex justify-between text-[11px] text-[#737373]">
                      <span className="text-white">{upd.authorName}</span>
                      <span className="font-mono">{upd.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="mt-1 text-[#D4D4D4]">{upd.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </ModalSheet>
    </div>
  );
}
