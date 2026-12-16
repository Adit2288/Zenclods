import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FileText, Search } from 'lucide-react';
import { api } from '../lib/api';
import type {
  ComplaintStatus,
  ConsumerComplaint,
  District,
  RewardStatus,
} from '../shared/types';
import { EmptyState, KpiCard, ModalSheet, MonoBarChart } from './MonochromePrimitives';

export type DncrpTab = 'complaints' | 'analytics';

interface DncrpDashboardProps {
  district: District | undefined;
  activeTab: DncrpTab;
  complaints: ConsumerComplaint[];
  onRefresh: () => Promise<void>;
}

export function DncrpDashboard({
  district,
  activeTab,
  complaints,
  onRefresh,
}: DncrpDashboardProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ComplaintStatus>('ALL');
  const [selected, setSelected] = useState<ConsumerComplaint | null>(null);
  const [status, setStatus] = useState<ComplaintStatus>('Under Review');
  const [rewardStatus, setRewardStatus] = useState<RewardStatus>('Eligible');
  const [enforcementAction, setEnforcementAction] = useState('');
  const [fineAmount, setFineAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    return complaints.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.id.toLowerCase().includes(q) ||
          c.shopName.toLowerCase().includes(q) ||
          c.productName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [complaints, statusFilter, search]);

  const totalFines = useMemo(
    () => complaints.reduce((acc, c) => acc + (c.fineAmountBdt ?? 0), 0),
    [complaints],
  );

  const statusChart = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of complaints) {
      counts[c.status] = (counts[c.status] ?? 0) + 1;
    }
    return Object.entries(counts).map(([label, value]) => ({ label, value }));
  }, [complaints]);

  const rewardChart = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of complaints) {
      counts[c.rewardStatus] = (counts[c.rewardStatus] ?? 0) + 1;
    }
    return Object.entries(counts).map(([label, value]) => ({ label, value }));
  }, [complaints]);

  const openComplaint = (c: ConsumerComplaint) => {
    setSelected(c);
    setStatus(c.status);
    setRewardStatus(c.rewardStatus);
    setEnforcementAction(c.enforcementAction ?? '');
    setFineAmount(c.fineAmountBdt ? String(c.fineAmountBdt) : '');
    setMessage('');
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    try {
      const res = await api.updateComplaint(selected.id, {
        status,
        rewardStatus,
        enforcementAction,
        fineAmountBdt: fineAmount ? Number(fineAmount) : undefined,
        message:
          message.trim() ||
          `Enforcement status updated to ${status}; Citizen reward marked ${rewardStatus}.`,
      });
      setSelected(res.complaint);
      setMessage('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          index={0}
          label="District Complaints"
          value={complaints.length}
          detail={`${district?.name ?? 'District'} DNCRP`}
        />
        <KpiCard
          index={1}
          label="Fines Imposed (BDT)"
          value={totalFines.toLocaleString()}
          detail="Under CRPA 2009"
        />
        <KpiCard
          index={2}
          label="Action Taken / Resolved"
          value={complaints.filter((c) => c.status === 'Action Taken' || c.status === 'Resolved').length}
          detail="Completed drives"
        />
        <KpiCard
          index={3}
          label="Rewards Approved"
          value={
            complaints.filter((c) => c.rewardStatus === 'Approved' || c.rewardStatus === 'Disbursed')
              .length
          }
          detail="25% citizen incentive"
        />
      </div>

      <AnimatePresence mode="wait">
        {activeTab === 'complaints' && (
          <motion.div
            key="dncrp-complaints"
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
                  placeholder="Search ID, shop, or product..."
                  aria-label="Search DNCRP complaints"
                  className="w-full rounded-lg border border-[#262626] bg-[#0A0A0A] py-2 pr-3 pl-9 text-xs text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-1">
                {(['ALL', 'Submitted', 'Under Review', 'Action Taken', 'Resolved'] as const).map(
                  (st) => (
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
                      {st === 'ALL' ? 'All' : st}
                    </button>
                  ),
                )}
              </div>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                title="No consumer complaints found"
                description="District consumer rights complaints will appear here as citizens submit them."
              />
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#1F1F1F] text-[#737373]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Complaint ID</th>
                        <th className="px-4 py-3 font-medium">Merchant &amp; Product</th>
                        <th className="px-4 py-3 text-right font-medium">MRP vs Charged</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Reward</th>
                        <th className="px-4 py-3 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A1A1A]">
                      {filtered.map((c) => (
                        <tr key={c.id} className="transition-colors hover:bg-[#111111]">
                          <td className="px-4 py-3.5 font-mono text-white whitespace-nowrap">
                            {c.id}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-medium text-white">{c.shopName}</p>
                            <p className="mt-0.5 text-[11px] text-[#737373]">{c.productName}</p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <span className="text-[#8A8A8A]">BDT {c.registeredMrp}</span>{' '}
                            <span className="text-white">/ BDT {c.sellingPrice}</span>
                            <span className="block text-[11px] text-white">
                              +{c.overchargePercent}% (+BDT {c.overchargeAmount})
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-white whitespace-nowrap">
                            {c.status}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[#D4D4D4] whitespace-nowrap">
                            {c.rewardStatus}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openComplaint(c)}
                              className="rounded-lg border border-[#262626] px-3 py-1.5 text-xs font-medium text-white hover:border-white"
                            >
                              Enforce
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

        {activeTab === 'analytics' && (
          <motion.div
            key="dncrp-analytics"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 gap-6 lg:grid-cols-2"
          >
            <MonoBarChart
              title="Complaints by Enforcement Status"
              subtitle={`${district?.name} District`}
              data={statusChart}
            />
            <MonoBarChart
              title="Citizen 25% Reward Pipeline"
              subtitle="CRPA 2009 Section 76 Incentive Status"
              data={rewardChart}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* DNCRP Enforcement & Reward Drawer */}
      <ModalSheet
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.id ?? 'DNCRP Enforcement'}
        subtitle={selected ? `${selected.shopName} · ${selected.districtName}` : undefined}
        maxWidthClass="max-w-xl"
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-3 gap-3 rounded-xl border border-[#262626] bg-black p-4 font-mono tabular-nums">
              <div>
                <span className="block text-[10px] text-[#737373]">Registered MRP</span>
                <span className="mt-0.5 block text-sm font-semibold text-white">
                  BDT {selected.registeredMrp}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-[#737373]">Selling Price</span>
                <span className="mt-0.5 block text-sm font-semibold text-white">
                  BDT {selected.sellingPrice}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-[#737373]">Overcharge</span>
                <span className="mt-0.5 block text-sm font-bold text-white">
                  +BDT {selected.overchargeAmount} ({selected.overchargePercent}%)
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <p className="font-semibold text-white">{selected.productName}</p>
              <p className="text-[#D4D4D4]">{selected.description}</p>
              <p className="font-mono text-[11px] text-[#737373]">
                Filed by {selected.citizenName} · BSTI {selected.bstiLicense || 'Unverified'}
              </p>
            </div>

            {selected.evidence.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {selected.evidence.map((ev) => (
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
            )}

            <form
              onSubmit={handleUpdate}
              className="space-y-3 rounded-xl border border-[#262626] bg-black p-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="dncrp-enf-status" className="block font-medium text-[#D4D4D4]">
                    Complaint Status
                  </label>
                  <select
                    id="dncrp-enf-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ComplaintStatus)}
                    className="mt-1 w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                  >
                    <option value="Submitted">Submitted</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Action Taken">Action Taken</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="dncrp-reward-status" className="block font-medium text-[#D4D4D4]">
                    Citizen Reward Status
                  </label>
                  <select
                    id="dncrp-reward-status"
                    value={rewardStatus}
                    onChange={(e) => setRewardStatus(e.target.value as RewardStatus)}
                    className="mt-1 w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Eligible">Eligible</option>
                    <option value="Approved">Approved</option>
                    <option value="Disbursed">Disbursed</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="dncrp-fine" className="block font-medium text-[#D4D4D4]">
                  Fine Imposed (BDT)
                </label>
                <input
                  id="dncrp-fine"
                  type="number"
                  min="0"
                  step="500"
                  value={fineAmount}
                  onChange={(e) => setFineAmount(e.target.value)}
                  placeholder="e.g., 20000"
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 font-mono text-xs text-white focus:border-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="dncrp-action" className="block font-medium text-[#D4D4D4]">
                  Enforcement Action Record
                </label>
                <input
                  id="dncrp-action"
                  type="text"
                  value={enforcementAction}
                  onChange={(e) => setEnforcementAction(e.target.value)}
                  placeholder="e.g., Mobile court fined merchant BDT 20,000 under CRPA Sec 40"
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="dncrp-note" className="block font-medium text-[#D4D4D4]">
                  Update Message to Citizen
                </label>
                <textarea
                  id="dncrp-note"
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Optional inspection note for citizen tracker..."
                  className="mt-1 w-full rounded-lg border border-[#262626] bg-[#0A0A0A] px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {busy ? 'Updating...' : 'Save Enforcement & Reward Decision'}
              </button>
            </form>
          </div>
        )}
      </ModalSheet>
    </div>
  );
}
