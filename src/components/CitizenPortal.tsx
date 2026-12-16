import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FileText,
  MapPin,
  Radio,
  ScanBarcode,
  ShieldAlert,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { findNearestThana } from '../shared/logic';
import type {
  BstiProduct,
  ConsumerComplaint,
  CrimeCase,
  District,
  PrefillComplaintPayload,
  PrefillCrimePayload,
  SosAlert,
  Thana,
  User,
} from '../shared/types';
import { BstiVerifier } from './BstiVerifier';
import { ConsumerComplaintWizard, CrimeReportWizard } from './CitizenWizards';
import { EmptyState, KpiCard, ModalSheet } from './MonochromePrimitives';

export type CitizenTab = 'overview' | 'crime' | 'dncrp' | 'bsti' | 'tracker';

interface CitizenPortalProps {
  user: User;
  activeTab: CitizenTab;
  onChangeTab: (tab: CitizenTab) => void;
  districts: District[];
  thanas: Thana[];
  bstiProducts: BstiProduct[];
  cases: CrimeCase[];
  complaints: ConsumerComplaint[];
  sosAlerts: SosAlert[];
  crimePrefill: PrefillCrimePayload | null;
  complaintPrefill: PrefillComplaintPayload | null;
  onClearCrimePrefill: () => void;
  onClearComplaintPrefill: () => void;
  onApplyComplaintPrefill: (payload: PrefillComplaintPayload) => void;
  onRefresh: () => Promise<void>;
  sosModalOpen: boolean;
  onOpenSosModal: () => void;
  onCloseSosModal: () => void;
}

export function CitizenPortal({
  user,
  activeTab,
  onChangeTab,
  districts,
  thanas,
  bstiProducts,
  cases,
  complaints,
  sosAlerts,
  crimePrefill,
  complaintPrefill,
  onClearCrimePrefill,
  onClearComplaintPrefill,
  onApplyComplaintPrefill,
  onRefresh,
  sosModalOpen,
  onOpenSosModal,
  onCloseSosModal,
}: CitizenPortalProps) {
  const [trackerFilter, setTrackerFilter] = useState<'all' | 'cases' | 'complaints'>('all');
  const [selectedCase, setSelectedCase] = useState<CrimeCase | null>(null);
  const [selectedComplaint, setSelectedComplaint] = useState<ConsumerComplaint | null>(null);

  // SOS state
  const [sosLandmark, setSosLandmark] = useState('Gulshan-2 Circle, near Road 71');
  const [sosNote, setSosNote] = useState('');
  const [sosThanaId, setSosThanaId] = useState(user.thanaId || thanas[0]?.id || 'th-gulshan');
  const [sosBusy, setSosBusy] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);

  const activeSos = useMemo(
    () => sosAlerts.find((s) => ['Active', 'Accepted', 'Dispatched'].includes(s.status)) ?? null,
    [sosAlerts],
  );

  const selectedSosThana = thanas.find((t) => t.id === sosThanaId) ?? thanas[0];

  const handleTriggerSos = async () => {
    setSosBusy(true);
    setSosError(null);
    try {
      const targetThana = selectedSosThana ?? thanas[0];
      await api.createSos({
        landmark: sosLandmark.trim() || targetThana.address,
        note: sosNote.trim() || 'Emergency police patrol requested via Zenclods SOS.',
        lat: targetThana.lat,
        lng: targetThana.lng,
        thanaId: targetThana.id,
      });
      await onRefresh();
      setSosNote('');
      onCloseSosModal();
    } catch (err) {
      setSosError(err instanceof Error ? err.message : 'Failed to dispatch SOS.');
    } finally {
      setSosBusy(false);
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nearest = findNearestThana(pos.coords.latitude, pos.coords.longitude, thanas);
        if (nearest) {
          setSosThanaId(nearest.thana.id);
          setSosLandmark(
            `GPS ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)} (${nearest.thana.name})`,
          );
        }
      },
      () => {
        // Keep manual landmark if permission denied
      },
    );
  };

  const handleCancelSos = async (id: string) => {
    setSosBusy(true);
    try {
      await api.updateSos(id, 'Cancelled');
      await onRefresh();
    } finally {
      setSosBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnimatePresence mode="wait">
        {activeTab === 'overview' && (
          <motion.div
            key="citizen-overview"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="space-y-6"
          >
            {/* Hero Emergency SOS & Primary Civic Dispatch */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="flex flex-col justify-between rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6 sm:p-8 lg:col-span-7">
                <div>
                  <p className="text-xs text-[#8A8A8A]">
                    Citizen Protection Portal · NID {user.nid || 'Verified Social Session'}
                  </p>
                  <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                    Welcome, {user.name.split(' ')[0]}
                  </h1>
                  <p className="mt-2 max-w-xl text-sm text-[#A3A3A3]">
                    File Thana-routed Crime Reports or General Diaries, verify BSTI product MRPs,
                    submit DNCRP overpricing complaints, or activate instant police SOS.
                  </p>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => onChangeTab('crime')}
                    className="flex items-center justify-between rounded-xl border border-[#262626] bg-black px-4 py-3.5 text-left transition-colors hover:border-white"
                  >
                    <div>
                      <span className="block text-xs font-semibold text-white">Crime / GD</span>
                      <span className="mt-0.5 block text-[11px] text-[#737373]">5-Step Filing</span>
                    </div>
                    <ShieldAlert className="h-4 w-4 text-white" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTab('dncrp')}
                    className="flex items-center justify-between rounded-xl border border-[#262626] bg-black px-4 py-3.5 text-left transition-colors hover:border-white"
                  >
                    <div>
                      <span className="block text-xs font-semibold text-white">DNCRP Claim</span>
                      <span className="mt-0.5 block text-[11px] text-[#737373]">Overpricing</span>
                    </div>
                    <ShoppingBag className="h-4 w-4 text-white" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTab('bsti')}
                    className="flex items-center justify-between rounded-xl border border-[#262626] bg-black px-4 py-3.5 text-left transition-colors hover:border-white"
                  >
                    <div>
                      <span className="block text-xs font-semibold text-white">BSTI Scan</span>
                      <span className="mt-0.5 block text-[11px] text-[#737373]">MRP Checker</span>
                    </div>
                    <ScanBarcode className="h-4 w-4 text-white" />
                  </button>
                </div>
              </div>

              {/* Animated Monochrome Emergency SOS Radar Panel */}
              <div className="relative flex flex-col items-center justify-between overflow-hidden rounded-2xl border border-[#262626] bg-[#0A0A0A] p-6 text-center lg:col-span-5">
                <div className="w-full text-left">
                  <p className="text-xs font-semibold text-white">Emergency SOS Dispatch</p>
                  <p className="mt-0.5 text-xs text-[#737373]">
                    {activeSos
                      ? `Live Beacon · ${activeSos.thanaName}`
                      : 'Routes instantly to nearest Bangladesh Police Thana'}
                  </p>
                </div>

                {/* Pulsing Monochrome Sonar Rings */}
                <div className="relative my-6 flex h-36 w-36 items-center justify-center">
                  <motion.span
                    animate={{ scale: [1, 1.75], opacity: [0.45, 0] }}
                    transition={{ duration: 2.1, repeat: Infinity, ease: 'easeOut' }}
                    className="pointer-events-none absolute h-24 w-24 rounded-full border border-white/60"
                  />
                  <motion.span
                    animate={{ scale: [1, 2.05], opacity: [0.3, 0] }}
                    transition={{ duration: 2.1, delay: 0.7, repeat: Infinity, ease: 'easeOut' }}
                    className="pointer-events-none absolute h-24 w-24 rounded-full border border-white/40"
                  />
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={onOpenSosModal}
                    className="relative z-10 flex h-24 w-24 flex-col items-center justify-center rounded-full border-2 border-white bg-white text-black shadow-[0_0_32px_rgba(255,255,255,0.22)] transition-colors hover:bg-[#E5E5E5]"
                  >
                    <Radio className="h-6 w-6 stroke-[2.4]" />
                    <span className="mt-1 font-mono text-xs font-bold tracking-wider">
                      {activeSos ? 'ACTIVE' : 'SOS'}
                    </span>
                  </motion.button>
                </div>

                {activeSos ? (
                  <div className="w-full space-y-2 rounded-xl border border-white/30 bg-black p-3 text-left text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-white">{activeSos.id}</span>
                      <span className="font-semibold text-white">{activeSos.status}</span>
                    </div>
                    <p className="truncate text-[#A3A3A3]">{activeSos.landmark}</p>
                    {activeSos.respondingOfficerName && (
                      <p className="text-[#D4D4D4]">Unit: {activeSos.respondingOfficerName}</p>
                    )}
                    <button
                      type="button"
                      disabled={sosBusy}
                      onClick={() => handleCancelSos(activeSos.id)}
                      className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#333333] py-1.5 text-xs font-medium text-white hover:border-white"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Emergency SOS
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#737373]">
                    Tap SOS to capture landmark &amp; alert nearest Thana patrol desk
                  </p>
                )}
              </div>
            </div>

            {/* Citizen KPI Row */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <KpiCard
                index={0}
                label="My Crime / GD Cases"
                value={cases.length}
                detail={`${cases.filter((c) => c.status !== 'Resolved').length} active filings`}
              />
              <KpiCard
                index={1}
                label="DNCRP Complaints"
                value={complaints.length}
                detail={`${complaints.filter((c) => c.rewardStatus === 'Approved' || c.rewardStatus === 'Disbursed').length} reward approved`}
              />
              <KpiCard
                index={2}
                label="BSTI Registry Items"
                value={bstiProducts.length}
                detail="Verified MRP catalog"
              />
              <KpiCard
                index={3}
                label="Emergency Beacons"
                value={sosAlerts.length}
                detail={activeSos ? `1 active (${activeSos.status})` : 'No active alerts'}
              />
            </div>

            {/* Recent Filings Preview */}
            <div className="rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6">
              <div className="mb-4 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-white">Recent Cases &amp; Claims</h2>
                  <p className="text-xs text-[#737373]">
                    Click any filing to inspect assigned officer and status timeline.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeTab('tracker')}
                  className="text-xs font-medium text-white underline-offset-4 hover:underline whitespace-nowrap shrink-0"
                >
                  Open Full Tracker
                </button>
              </div>

              {cases.length === 0 && complaints.length === 0 ? (
                <EmptyState
                  title="No filings yet"
                  description="Submit a Crime Report, General Diary, or DNCRP overpricing complaint to track status here."
                  actionLabel="File Crime Report / GD"
                  onAction={() => onChangeTab('crime')}
                />
              ) : (
                <div className="divide-y divide-[#1F1F1F]">
                  {cases.slice(0, 3).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCase(c)}
                      className="flex w-full flex-col justify-between gap-2 py-3.5 text-left transition-colors hover:bg-[#111111] sm:flex-row sm:items-center sm:px-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{c.title}</p>
                        <p className="mt-0.5 font-mono text-xs text-[#8A8A8A]">
                          {c.id} · {c.policeStationName} · {c.assignedOfficerName}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-medium text-white shrink-0">
                        {c.status}
                      </span>
                    </button>
                  ))}
                  {complaints.slice(0, 2).map((comp) => (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => setSelectedComplaint(comp)}
                      className="flex w-full flex-col justify-between gap-2 py-3.5 text-left transition-colors hover:bg-[#111111] sm:flex-row sm:items-center sm:px-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">
                          {comp.productName} — {comp.shopName}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[#8A8A8A]">
                          {comp.id} · {comp.districtName} DNCRP · Overcharge +BDT{' '}
                          {comp.overchargeAmount}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-medium text-white shrink-0">
                        {comp.status} · Reward {comp.rewardStatus}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {activeTab === 'crime' && (
          <motion.div
            key="citizen-crime"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <CrimeReportWizard
              districts={districts}
              thanas={thanas}
              prefill={crimePrefill}
              onClearPrefill={onClearCrimePrefill}
              onSubmitted={async () => {
                await onRefresh();
              }}
            />
          </motion.div>
        )}

        {activeTab === 'dncrp' && (
          <motion.div
            key="citizen-dncrp"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <ConsumerComplaintWizard
              districts={districts}
              bstiProducts={bstiProducts}
              prefill={complaintPrefill}
              onClearPrefill={onClearComplaintPrefill}
              onSubmitted={async () => {
                await onRefresh();
              }}
            />
          </motion.div>
        )}

        {activeTab === 'bsti' && (
          <motion.div
            key="citizen-bsti"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <BstiVerifier
              products={bstiProducts}
              onPrefillComplaint={(payload) => {
                onApplyComplaintPrefill(payload);
                onChangeTab('dncrp');
              }}
            />
          </motion.div>
        )}

        {activeTab === 'tracker' && (
          <motion.div
            key="citizen-tracker"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">Case &amp; Complaint Tracker</h2>
                <p className="text-xs text-[#737373]">
                  Live status timeline, assigned officer, and official investigation updates.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-1">
                {(
                  [
                    { id: 'all', label: 'All Filings' },
                    { id: 'cases', label: `Crime/GD (${cases.length})` },
                    { id: 'complaints', label: `DNCRP (${complaints.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTrackerFilter(f.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      trackerFilter === f.id
                        ? 'bg-white text-black'
                        : 'text-[#A3A3A3] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {(trackerFilter === 'all' || trackerFilter === 'cases') &&
                cases.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCase(c)}
                    className="flex w-full flex-col justify-between gap-3 rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 text-left transition-colors hover:border-white sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-[#8A8A8A]">
                        {c.id} · {c.type} · {c.category}
                      </p>
                      <p className="mt-1 truncate text-sm font-semibold text-white">{c.title}</p>
                      <p className="mt-1 text-xs text-[#A3A3A3]">
                        {c.policeStationName} · Officer: {c.assignedOfficerName} ·{' '}
                        {c.incidentDate}
                      </p>
                    </div>
                    <div className="shrink-0 text-left sm:text-right">
                      <p className="font-mono text-xs font-semibold text-white">{c.status}</p>
                      <p className="mt-0.5 text-[11px] text-[#737373]">
                        {c.updates.length} update(s)
                      </p>
                    </div>
                  </button>
                ))}

              {(trackerFilter === 'all' || trackerFilter === 'complaints') &&
                complaints.map((comp) => (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => setSelectedComplaint(comp)}
                    className="flex w-full flex-col justify-between gap-3 rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-4 text-left transition-colors hover:border-white sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-[#8A8A8A]">
                        {comp.id} · DNCRP · {comp.districtName}
                      </p>
                      <p className="mt-1 truncate text-sm font-semibold text-white">
                        {comp.productName} at {comp.shopName}
                      </p>
                      <p className="mt-1 font-mono text-xs text-[#A3A3A3] tabular-nums">
                        MRP BDT {comp.registeredMrp} vs Charged BDT {comp.sellingPrice} (+BDT{' '}
                        {comp.overchargeAmount})
                      </p>
                    </div>
                    <div className="shrink-0 text-left sm:text-right">
                      <p className="font-mono text-xs font-semibold text-white">{comp.status}</p>
                      <p className="mt-0.5 text-[11px] text-[#A3A3A3]">
                        Reward: {comp.rewardStatus}
                      </p>
                    </div>
                  </button>
                ))}

              {cases.length === 0 && complaints.length === 0 && (
                <EmptyState
                  title="No filings recorded"
                  description="Your submitted Crime Reports, General Diaries, and DNCRP complaints will appear here."
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Emergency SOS Activation Modal */}
      <ModalSheet
        open={sosModalOpen}
        onClose={onCloseSosModal}
        title="Activate Emergency SOS"
        subtitle="Immediate alert routing to nearest Bangladesh Police Thana"
      >
        <div className="space-y-4">
          {sosError && (
            <div role="alert" className="rounded-lg border border-white/40 bg-[#141414] p-3 text-xs">
              {sosError}
            </div>
          )}

          <div>
            <label htmlFor="sos-thana" className="block text-xs font-medium text-[#D4D4D4]">
              Nearest Police Station (Auto-Routed)
            </label>
            <select
              id="sos-thana"
              value={sosThanaId}
              onChange={(e) => setSosThanaId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
            >
              {thanas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.stationCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="sos-landmark" className="block text-xs font-medium text-[#D4D4D4]">
                Current Landmark / Street
              </label>
              <button
                type="button"
                onClick={handleCaptureGps}
                className="inline-flex items-center gap-1 text-[11px] text-white underline-offset-2 hover:underline"
              >
                <MapPin className="h-3 w-3" /> Use GPS
              </button>
            </div>
            <input
              id="sos-landmark"
              type="text"
              value={sosLandmark}
              onChange={(e) => setSosLandmark(e.target.value)}
              placeholder="e.g., Front of Gulshan-2 Pink City"
              className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="sos-note" className="block text-xs font-medium text-[#D4D4D4]">
              Emergency Context (Optional)
            </label>
            <textarea
              id="sos-note"
              rows={2}
              value={sosNote}
              onChange={(e) => setSosNote(e.target.value)}
              placeholder="Briefly describe the immediate threat..."
              className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCloseSosModal}
              className="rounded-lg border border-[#262626] px-4 py-2.5 text-xs font-medium text-[#A3A3A3] hover:border-white hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={sosBusy}
              onClick={handleTriggerSos}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
            >
              <Radio className="h-3.5 w-3.5" />
              {sosBusy ? 'Dispatching...' : 'Transmit SOS Beacon Now'}
            </button>
          </div>
        </div>
      </ModalSheet>

      {/* Case Inspection Drawer */}
      <ModalSheet
        open={selectedCase !== null}
        onClose={() => setSelectedCase(null)}
        title={selectedCase?.id ?? 'Case Details'}
        subtitle={
          selectedCase
            ? `${selectedCase.policeStationName} · ${selectedCase.assignedOfficerName}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {selectedCase && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[#1F1F1F] pb-3">
              <span className="text-sm font-semibold text-white">{selectedCase.title}</span>
              <span className="font-mono font-semibold text-white">{selectedCase.status}</span>
            </div>
            <p className="leading-relaxed text-[#D4D4D4]">{selectedCase.description}</p>
            <p className="font-mono text-[#8A8A8A]">
              {selectedCase.landmark} · {selectedCase.incidentDate} {selectedCase.incidentTime}
            </p>

            {selectedCase.evidence.length > 0 && (
              <div className="space-y-2 pt-2">
                <p className="font-semibold text-white">Uploaded Evidence</p>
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

            <div className="border-t border-[#1F1F1F] pt-4">
              <p className="mb-3 font-semibold text-white">Investigation Timeline</p>
              {selectedCase.updates.length === 0 ? (
                <p className="text-[#737373]">Awaiting initial officer review.</p>
              ) : (
                <ol className="space-y-3">
                  {selectedCase.updates.map((upd) => (
                    <li
                      key={upd.id}
                      className="rounded-lg border border-[#1F1F1F] bg-black p-3"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#737373]">
                        <span className="font-medium text-white">{upd.authorName}</span>
                        <span className="font-mono">{upd.createdAt.slice(0, 16).replace('T', ' ')}</span>
                      </div>
                      <p className="mt-1 text-[#D4D4D4]">{upd.message}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </ModalSheet>

      {/* Complaint Inspection Drawer */}
      <ModalSheet
        open={selectedComplaint !== null}
        onClose={() => setSelectedComplaint(null)}
        title={selectedComplaint?.id ?? 'Complaint Details'}
        subtitle={
          selectedComplaint
            ? `${selectedComplaint.districtName} DNCRP · ${selectedComplaint.assignedOfficerName}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {selectedComplaint && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[#1F1F1F] pb-3">
              <span className="text-sm font-semibold text-white">
                {selectedComplaint.productName}
              </span>
              <span className="font-mono font-semibold text-white">{selectedComplaint.status}</span>
            </div>
            <p className="text-[#A3A3A3]">
              {selectedComplaint.shopName} · {selectedComplaint.shopAddress}
            </p>
            <div className="grid grid-cols-3 gap-3 rounded-xl border border-[#1F1F1F] bg-black p-3 font-mono tabular-nums">
              <div>
                <span className="block text-[10px] text-[#737373]">MRP</span>
                <span className="text-sm font-semibold text-white">
                  BDT {selectedComplaint.registeredMrp}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-[#737373]">Charged</span>
                <span className="text-sm font-semibold text-white">
                  BDT {selectedComplaint.sellingPrice}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-[#737373]">Reward</span>
                <span className="text-sm font-semibold text-white">
                  {selectedComplaint.rewardStatus}
                </span>
              </div>
            </div>
            <p className="leading-relaxed text-[#D4D4D4]">{selectedComplaint.description}</p>
            {selectedComplaint.enforcementAction && (
              <div className="rounded-lg border border-white/30 bg-black p-3">
                <p className="font-semibold text-white">Enforcement Action</p>
                <p className="mt-1 text-[#D4D4D4]">{selectedComplaint.enforcementAction}</p>
              </div>
            )}
          </div>
        )}
      </ModalSheet>
    </div>
  );
}
