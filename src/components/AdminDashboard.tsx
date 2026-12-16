import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BrainCircuit, Download, Plus, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import type {
  AuditLog,
  ConsumerComplaint,
  CrimeCase,
  CrimeIntelReport,
  District,
  SosAlert,
  Thana,
  User,
  UserRole,
} from '../shared/types';
import { CrimeHeatmap } from './CrimeHeatmap';
import { KpiCard, MonoBarChart } from './MonochromePrimitives';

export type AdminTab = 'overview' | 'heatmap' | 'intelligence' | 'jurisdictions' | 'audit';

interface AdminDashboardProps {
  activeTab: AdminTab;
  districts: District[];
  thanas: Thana[];
  cases: CrimeCase[];
  complaints: ConsumerComplaint[];
  sosAlerts: SosAlert[];
  users: User[];
  auditLogs: AuditLog[];
  intelReports: CrimeIntelReport[];
  onRefresh: () => Promise<void>;
}

const WEATHER_OPTIONS = [
  'Clear Night',
  'Heavy Monsoon Rain',
  'Light Fog / Low Visibility',
  'Hot & Humid Afternoon',
  'Stormy / Power Outage Risk',
];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_SLOTS = [
  '00:00 - 04:59 (Late Night)',
  '05:00 - 11:59 (Morning)',
  '12:00 - 16:59 (Afternoon)',
  '17:00 - 19:59 (Evening Rush)',
  '20:00 - 23:59 (Late Evening)',
];

export function AdminDashboard({
  activeTab,
  districts,
  thanas,
  cases,
  complaints,
  sosAlerts,
  users,
  auditLogs,
  intelReports,
  onRefresh,
}: AdminDashboardProps) {
  // Heatmap filter state
  const [mapDistrict, setMapDistrict] = useState('ALL');
  const [mapThana, setMapThana] = useState('ALL');
  const [mapCategory, setMapCategory] = useState('ALL');
  const [mapFromDate, setMapFromDate] = useState('');
  const [showRiskZones, setShowRiskZones] = useState(true);

  // AI Crime Intelligence form state
  const [aiDistrictId, setAiDistrictId] = useState(districts[0]?.id ?? 'dist-dhaka');
  const [aiThanaId, setAiThanaId] = useState(thanas[0]?.id ?? 'th-gulshan');
  const [aiWeather, setAiWeather] = useState(WEATHER_OPTIONS[2]);
  const [aiDay, setAiDay] = useState('Friday');
  const [aiDate, setAiDate] = useState(new Date().toISOString().slice(0, 10));
  const [aiTimeSlot, setAiTimeSlot] = useState(TIME_SLOTS[4]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<CrimeIntelReport | null>(
    intelReports[0] ?? null,
  );

  // Add Thana form
  const [newThanaName, setNewThanaName] = useState('');
  const [newThanaDistrict, setNewThanaDistrict] = useState(districts[0]?.id ?? 'dist-dhaka');
  const [newStationCode, setNewStationCode] = useState('');
  const [newThanaAddress, setNewThanaAddress] = useState('');
  const [newDutyPhone, setNewDutyPhone] = useState('');
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(cases.map((c) => c.category))),
    [cases],
  );

  const filteredMapCases = useMemo(() => {
    return cases.filter((c) => {
      if (mapDistrict !== 'ALL' && c.districtId !== mapDistrict) return false;
      if (mapThana !== 'ALL' && c.thanaId !== mapThana) return false;
      if (mapCategory !== 'ALL' && c.category !== mapCategory) return false;
      if (mapFromDate && c.incidentDate < mapFromDate) return false;
      return true;
    });
  }, [cases, mapDistrict, mapThana, mapCategory, mapFromDate]);

  const mapCenter = useMemo<[number, number]>(() => {
    if (mapThana !== 'ALL') {
      const t = thanas.find((item) => item.id === mapThana);
      if (t) return [t.lat, t.lng];
    }
    if (mapDistrict !== 'ALL') {
      const d = districts.find((item) => item.id === mapDistrict);
      if (d) return [d.lat, d.lng];
    }
    return [23.8103, 90.4125];
  }, [mapDistrict, mapThana, districts, thanas]);

  const districtCrimeStats = useMemo(() => {
    return districts.map((d) => ({
      label: d.name,
      value: cases.filter((c) => c.districtId === d.id).length,
    }));
  }, [districts, cases]);

  const categoryCrimeStats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of cases) {
      counts[c.category] = (counts[c.category] ?? 0) + 1;
    }
    return Object.entries(counts)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [cases]);

  const aiDistrictThanas = useMemo(
    () => thanas.filter((t) => t.districtId === aiDistrictId),
    [thanas, aiDistrictId],
  );

  const handleGenerateIntel = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiError(null);
    setAiBusy(true);
    try {
      const res = await api.generateCrimeIntelligence({
        districtId: aiDistrictId,
        thanaId: aiThanaId,
        weather: aiWeather,
        dayOfWeek: aiDay,
        date: aiDate,
        timeSlot: aiTimeSlot,
      });
      setActiveReport(res.report);
      await onRefresh();
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate AI Crime Intelligence report.',
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleAddThana = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThanaName.trim()) return;
    setAdminFeedback(null);
    const dist = districts.find((d) => d.id === newThanaDistrict) ?? districts[0];
    await api.createThana({
      name: newThanaName.trim(),
      districtId: dist.id,
      stationCode: newStationCode.trim() || `BD-${Math.floor(100 + Math.random() * 899)}`,
      address: newThanaAddress.trim() || `${newThanaName.trim()}, ${dist.name}`,
      lat: dist.lat + (Math.random() - 0.5) * 0.04,
      lng: dist.lng + (Math.random() - 0.5) * 0.04,
      dutyPhone: newDutyPhone.trim() || '01320-049999',
    });
    setNewThanaName('');
    setNewStationCode('');
    setNewThanaAddress('');
    setNewDutyPhone('');
    setAdminFeedback('Police station registered and added to nationwide routing table.');
    await onRefresh();
  };

  const handleRoleUpdate = async (
    targetUser: User,
    role: UserRole,
    districtId?: string,
    thanaId?: string,
  ) => {
    setAdminFeedback(null);
    await api.updateUserRole(targetUser.id, { role, districtId, thanaId });
    setAdminFeedback(`Updated ${targetUser.name} (${role}).`);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          index={0}
          label="Nationwide Crime / GD"
          value={cases.length}
          detail={`${cases.filter((c) => c.status !== 'Resolved').length} open nationwide`}
        />
        <KpiCard
          index={1}
          label="DNCRP Complaints"
          value={complaints.length}
          detail={`BDT ${complaints.reduce((s, c) => s + (c.fineAmountBdt ?? 0), 0).toLocaleString()} fined`}
        />
        <KpiCard
          index={2}
          label="Active SOS Beacons"
          value={sosAlerts.filter((s) => ['Active', 'Accepted', 'Dispatched'].includes(s.status)).length}
          detail={`${thanas.length} connected Thanas`}
        />
        <KpiCard
          index={3}
          label="Registered Accounts"
          value={users.length}
          detail={`${districts.length} active districts`}
        />
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'overview' && (
          <motion.div
            key="admin-overview"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-2"
          >
            <MonoBarChart
              title="Nationwide Cases by District"
              subtitle="Dhaka · Chattogram · Sylhet · Rajshahi"
              data={districtCrimeStats}
            />
            <MonoBarChart
              title="Incidents by Crime Category"
              subtitle="Combined FIR & General Diary filings"
              data={categoryCrimeStats}
            />
          </motion.div>
        )}

        {activeTab === 'heatmap' && (
          <motion.div
            key="admin-heatmap"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="map-dist" className="block text-[11px] text-[#737373]">
                  District
                </label>
                <select
                  id="map-dist"
                  value={mapDistrict}
                  onChange={(e) => {
                    setMapDistrict(e.target.value);
                    setMapThana('ALL');
                  }}
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  <option value="ALL">All Districts</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="map-thana" className="block text-[11px] text-[#737373]">
                  Thana
                </label>
                <select
                  id="map-thana"
                  value={mapThana}
                  onChange={(e) => setMapThana(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  <option value="ALL">All Thanas</option>
                  {thanas
                    .filter((t) => mapDistrict === 'ALL' || t.districtId === mapDistrict)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label htmlFor="map-cat" className="block text-[11px] text-[#737373]">
                  Crime Category
                </label>
                <select
                  id="map-cat"
                  value={mapCategory}
                  onChange={(e) => setMapCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="map-date" className="block text-[11px] text-[#737373]">
                  From Date
                </label>
                <input
                  id="map-date"
                  type="date"
                  value={mapFromDate}
                  onChange={(e) => setMapFromDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-2.5 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setShowRiskZones((v) => !v)}
                  className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    showRiskZones
                      ? 'border-white bg-white text-black'
                      : 'border-[#262626] bg-black text-[#A3A3A3]'
                  }`}
                >
                  AI Risk Zones: {showRiskZones ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <CrimeHeatmap
              cases={filteredMapCases}
              thanas={thanas}
              sosAlerts={sosAlerts}
              intelReports={intelReports}
              showRiskZones={showRiskZones}
              center={mapCenter}
              zoom={mapThana !== 'ALL' ? 13 : mapDistrict !== 'ALL' ? 11 : 7}
              heightClass="h-[460px]"
            />
          </motion.div>
        )}

        {activeTab === 'intelligence' && (
          <motion.div
            key="admin-intel"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          >
            {/* Input Parameters Panel */}
            <form
              onSubmit={handleGenerateIntel}
              className="space-y-4 rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6 lg:col-span-5"
            >
              <div>
                <h2 className="text-base font-semibold text-white">AI Crime Intelligence Engine</h2>
                <p className="mt-1 text-xs text-[#737373]">
                  Combines historical Zenclods Thana crime records with weather, day, and time
                  windows using Gemini to estimate crime risk and patrol deployment.
                </p>
              </div>

              {aiError && (
                <div role="alert" className="rounded-lg border border-white/40 bg-[#141414] p-3 text-xs">
                  {aiError}
                </div>
              )}

              <div>
                <label htmlFor="ai-district" className="block text-xs font-medium text-[#D4D4D4]">
                  District
                </label>
                <select
                  id="ai-district"
                  value={aiDistrictId}
                  onChange={(e) => {
                    setAiDistrictId(e.target.value);
                    const first = thanas.find((t) => t.districtId === e.target.value);
                    if (first) setAiThanaId(first.id);
                  }}
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ai-thana" className="block text-xs font-medium text-[#D4D4D4]">
                  Target Thana
                </label>
                <select
                  id="ai-thana"
                  value={aiThanaId}
                  onChange={(e) => setAiThanaId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  {aiDistrictThanas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ai-weather" className="block text-xs font-medium text-[#D4D4D4]">
                  Weather Condition
                </label>
                <select
                  id="ai-weather"
                  value={aiWeather}
                  onChange={(e) => setAiWeather(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  {WEATHER_OPTIONS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ai-day" className="block text-xs font-medium text-[#D4D4D4]">
                    Day of Week
                  </label>
                  <select
                    id="ai-day"
                    value={aiDay}
                    onChange={(e) => setAiDay(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                  >
                    {DAYS.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ai-date" className="block text-xs font-medium text-[#D4D4D4]">
                    Date
                  </label>
                  <input
                    id="ai-date"
                    type="date"
                    value={aiDate}
                    onChange={(e) => setAiDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ai-time" className="block text-xs font-medium text-[#D4D4D4]">
                  Time Window
                </label>
                <select
                  id="ai-time"
                  value={aiTimeSlot}
                  onChange={(e) => setAiTimeSlot(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={aiBusy}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <BrainCircuit className="h-4 w-4" />
                {aiBusy ? 'Analyzing with Gemini...' : 'Run Crime Probability Analysis'}
              </button>
            </form>

            {/* Report Output Panel */}
            <div className="space-y-4 rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6 lg:col-span-7">
              {activeReport ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1F1F1F] pb-5">
                    <div>
                      <p className="font-mono text-xs text-[#8A8A8A]">
                        {activeReport.thanaName} · {activeReport.dayOfWeek} · {activeReport.date}
                      </p>
                      <h3 className="mt-1 text-xl font-bold text-white">
                        Risk Assessment: {activeReport.riskLevel}
                      </h3>
                      <p className="mt-1 text-xs text-[#A3A3A3]">
                        {activeReport.weather} · {activeReport.timeSlot} ·{' '}
                        {activeReport.historicalCount} historical record(s) analyzed
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/30 bg-black px-5 py-3 text-right">
                      <span className="block text-[11px] text-[#8A8A8A]">Estimated Score</span>
                      <span className="font-mono text-3xl font-bold text-white tabular-nums">
                        {activeReport.probabilityScore}%
                      </span>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-white">Intelligence Briefing</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#D4D4D4]">
                      {activeReport.intelligenceReport}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-[#1F1F1F] bg-black p-4">
                      <p className="text-xs font-semibold text-white">Key Risk Factors</p>
                      <ul className="mt-2.5 space-y-2 text-xs text-[#A3A3A3]">
                        {activeReport.riskFactors.map((f, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {idx + 1}. {f}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl border border-[#1F1F1F] bg-black p-4">
                      <p className="text-xs font-semibold text-white">Patrol Recommendations</p>
                      <ul className="mt-2.5 space-y-2 text-xs text-[#A3A3A3]">
                        {activeReport.patrolRecommendations.map((r, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {idx + 1}. {r}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="py-12 text-center text-xs text-[#737373]">
                  Select a Thana and environmental parameters to generate an AI Crime Intelligence
                  report.
                </p>
              )}
            </div>
          </motion.div>
        )}

        {activeTab === 'jurisdictions' && (
          <motion.div
            key="admin-jurisdictions"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {adminFeedback && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-[#333333] bg-[#0A0A0A] px-4 py-3 text-xs text-white"
              >
                <ShieldCheck className="h-4 w-4" />
                {adminFeedback}
              </div>
            )}

            {/* Add Police Station (Thana) */}
            <form
              onSubmit={handleAddThana}
              className="rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6"
            >
              <h2 className="text-base font-semibold text-white">
                Register Police Station (Thana)
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <input
                  type="text"
                  required
                  value={newThanaName}
                  onChange={(e) => setNewThanaName(e.target.value)}
                  placeholder="Thana Name (e.g., Banani Thana)"
                  aria-label="New Thana Name"
                  className="rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
                <select
                  value={newThanaDistrict}
                  onChange={(e) => setNewThanaDistrict(e.target.value)}
                  aria-label="New Thana District"
                  className="rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newStationCode}
                  onChange={(e) => setNewStationCode(e.target.value)}
                  placeholder="Code (e.g., DMP-BAN-06)"
                  aria-label="Station Code"
                  className="rounded-lg border border-[#262626] bg-black px-3 py-2 font-mono text-xs text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
                <input
                  type="text"
                  value={newDutyPhone}
                  onChange={(e) => setNewDutyPhone(e.target.value)}
                  placeholder="Duty Phone"
                  aria-label="Duty Phone"
                  className="rounded-lg border border-[#262626] bg-black px-3 py-2 font-mono text-xs text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Thana
                </button>
              </div>
            </form>

            {/* User & Role Assignment Table */}
            <div className="overflow-hidden rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A]">
              <div className="border-b border-[#1F1F1F] px-5 py-4">
                <h2 className="text-base font-semibold text-white">
                  User, Officer &amp; Role Management
                </h2>
                <p className="text-xs text-[#737373]">
                  Assign Police officers to Thanas and DNCRP officers to Districts.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#1F1F1F] text-[#737373]">
                    <tr>
                      <th className="px-4 py-3 font-medium">User</th>
                      <th className="px-4 py-3 font-medium">Role</th>
                      <th className="px-4 py-3 font-medium">District</th>
                      <th className="px-4 py-3 font-medium">Thana Assignment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1A1A]">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-[#111111]">
                        <td className="px-4 py-3">
                          <p className="font-medium text-white">{u.name}</p>
                          <p className="font-mono text-[11px] text-[#737373]">
                            {u.email} · {u.provider}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Role for ${u.name}`}
                            value={u.role}
                            onChange={(e) =>
                              handleRoleUpdate(
                                u,
                                e.target.value as UserRole,
                                u.districtId,
                                u.thanaId,
                              )
                            }
                            className="rounded-lg border border-[#262626] bg-black px-2.5 py-1.5 font-mono text-xs text-white focus:border-white focus:outline-none"
                          >
                            <option value="CITIZEN">CITIZEN</option>
                            <option value="POLICE">POLICE</option>
                            <option value="DNCRP">DNCRP</option>
                            <option value="ADMIN">ADMIN</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`District for ${u.name}`}
                            value={u.districtId || ''}
                            onChange={(e) =>
                              handleRoleUpdate(u, u.role, e.target.value, u.thanaId)
                            }
                            className="rounded-lg border border-[#262626] bg-black px-2.5 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                          >
                            <option value="">National</option>
                            {districts.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Thana for ${u.name}`}
                            value={u.thanaId || ''}
                            onChange={(e) =>
                              handleRoleUpdate(u, u.role, u.districtId, e.target.value)
                            }
                            className="rounded-lg border border-[#262626] bg-black px-2.5 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                          >
                            <option value="">Unassigned</option>
                            {thanas.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'audit' && (
          <motion.div
            key="admin-audit"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">National Audit Logs &amp; CSV Export</h2>
                <p className="text-xs text-[#737373]">
                  Immutable trail of authentication, filings, SOS dispatches, and enforcement actions.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => api.downloadCsv('cases')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs font-medium text-white hover:border-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Cases CSV
                </button>
                <button
                  type="button"
                  onClick={() => api.downloadCsv('complaints')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs font-medium text-white hover:border-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Complaints CSV
                </button>
                <button
                  type="button"
                  onClick={() => api.downloadCsv('logs')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Audit CSV
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#1F1F1F] text-[#737373]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Timestamp</th>
                      <th className="px-4 py-3 font-medium">Actor</th>
                      <th className="px-4 py-3 font-medium">Action</th>
                      <th className="px-4 py-3 font-medium">Target</th>
                      <th className="px-4 py-3 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1A1A]">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#111111]">
                        <td className="px-4 py-3 font-mono text-[#8A8A8A] whitespace-nowrap">
                          {log.timestamp.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="px-4 py-3 text-white whitespace-nowrap">
                          {log.actorName}{' '}
                          <span className="font-mono text-[10px] text-[#737373]">
                            ({log.actorRole})
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-white whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#A3A3A3] whitespace-nowrap">
                          {log.targetId}
                        </td>
                        <td className="px-4 py-3 text-[#D4D4D4]">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
