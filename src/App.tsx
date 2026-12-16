import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Building2,
  ClipboardList,
  FileWarning,
  LayoutDashboard,
  Lock,
  Map,
  Radio,
  ScanBarcode,
  ScrollText,
  ShieldAlert,
  ShoppingBag,
} from 'lucide-react';
import { api, setAuthToken } from './lib/api';
import type {
  BootstrapPayload,
  PrefillComplaintPayload,
  PrefillCrimePayload,
  PrefillPayload,
  User,
} from './shared/types';
import { AdminDashboard, type AdminTab } from './components/AdminDashboard';
import { AppShell, type NavItem } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { CitizenPortal, type CitizenTab } from './components/CitizenPortal';
import { DncrpDashboard, type DncrpTab } from './components/DncrpDashboard';
import { ModalSheet, SkeletonRows } from './components/MonochromePrimitives';
import { PoliceDashboard, type PoliceTab } from './components/PoliceDashboard';
import { SentinelPrimeDrawer } from './components/SentinelPrimeDrawer';

export default function App() {
  const [initializing, setInitializing] = useState(true);
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);

  // Per-role active tab state
  const [citizenTab, setCitizenTab] = useState<CitizenTab>('overview');
  const [policeTab, setPoliceTab] = useState<PoliceTab>('cases');
  const [dncrpTab, setDncrpTab] = useState<DncrpTab>('complaints');
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');

  // Citizen SOS modal & Sentinel Prime prefill states
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [crimePrefill, setCrimePrefill] = useState<PrefillCrimePayload | null>(null);
  const [complaintPrefill, setComplaintPrefill] = useState<PrefillComplaintPayload | null>(null);

  // Hidden Admin Modal inside authenticated sessions (allows switching to Admin via Ctrl+Alt+A or 5 logo clicks)
  const [inAppAdminEmail, setInAppAdminEmail] = useState('');
  const [inAppAdminPw, setInAppAdminPw] = useState('');
  const [inAppAdminErr, setInAppAdminErr] = useState<string | null>(null);
  const [inAppAdminBusy, setInAppAdminBusy] = useState(false);

  const loadWorkspace = useCallback(async () => {
    const payload = await api.bootstrap();
    setData(payload);
  }, []);

  // Hydrate existing HttpOnly JWT session cookie on reload without triggering 401 console noise
  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        const session = await api.session();
        if (!active || !session.authenticated || !session.token) return;
        setAuthToken(session.token);
        const payload = await api.bootstrap();
        if (!active) return;
        setData(payload);
      } catch {
        // Not signed in yet
      } finally {
        if (active) setInitializing(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, []);

  // Global Hidden Admin Shortcut: Ctrl + Alt + A
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAdminModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleAuthenticated = async (_user: User, token: string) => {
    setAuthToken(token);
    await loadWorkspace();
    setCitizenTab('overview');
    setPoliceTab('cases');
    setDncrpTab('complaints');
    setAdminTab('overview');
    window.scrollTo({ top: 0 });
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAuthToken(null);
    setData(null);
  };

  const handleInAppAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setInAppAdminErr(null);
    setInAppAdminBusy(true);
    try {
      const res = await api.login(inAppAdminEmail, inAppAdminPw, true);
      setAdminModalOpen(false);
      setInAppAdminEmail('');
      setInAppAdminPw('');
      await handleAuthenticated(res.user, res.token);
    } catch (err) {
      setInAppAdminErr(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setInAppAdminBusy(false);
    }
  };

  const handleSentinelPrimePrefill = (payload: PrefillPayload) => {
    if (payload.target === 'CRIME') {
      setCrimePrefill(payload);
      setCitizenTab('crime');
    } else {
      setComplaintPrefill(payload);
      setCitizenTab('dncrp');
    }
  };

  const user = data?.user ?? null;

  const userThana = useMemo(
    () => data?.thanas.find((t) => t.id === user?.thanaId),
    [data?.thanas, user?.thanaId],
  );
  const userDistrict = useMemo(
    () => data?.districts.find((d) => d.id === user?.districtId),
    [data?.districts, user?.districtId],
  );

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-6">
        <div className="w-full max-w-md space-y-4">
          <p className="font-mono text-xs text-[#737373]">Initializing Zenclods session...</p>
          <SkeletonRows rows={3} />
        </div>
      </div>
    );
  }

  if (!user || !data) {
    return (
      <AuthScreen
        onAuthenticated={handleAuthenticated}
        adminModalOpen={adminModalOpen}
        onOpenAdminModal={() => setAdminModalOpen(true)}
        onCloseAdminModal={() => setAdminModalOpen(false)}
      />
    );
  }

  const activeSosCount = data.sosAlerts.filter((s) =>
    ['Active', 'Accepted', 'Dispatched'].includes(s.status),
  ).length;

  let navItems: NavItem[] = [];
  let activeTab = '';
  let onSelectTab: (id: string) => void = () => {};
  let roleLabel = 'Citizen';
  let jurisdictionLabel = userDistrict?.name ?? 'Bangladesh';

  if (user.role === 'CITIZEN') {
    roleLabel = 'Citizen';
    jurisdictionLabel = userThana?.name ?? userDistrict?.name ?? 'Bangladesh';
    activeTab = citizenTab;
    onSelectTab = (id) => setCitizenTab(id as CitizenTab);
    navItems = [
      { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
      { id: 'crime', label: 'Crime / GD', shortLabel: 'Crime', icon: ShieldAlert },
      { id: 'dncrp', label: 'DNCRP Claim', shortLabel: 'DNCRP', icon: ShoppingBag },
      { id: 'bsti', label: 'BSTI Verify', shortLabel: 'BSTI', icon: ScanBarcode },
      {
        id: 'tracker',
        label: 'Case Tracker',
        shortLabel: 'Track',
        icon: ClipboardList,
        badgeCount: data.cases.length + data.complaints.length,
      },
    ];
  } else if (user.role === 'POLICE') {
    roleLabel = 'Police Officer';
    jurisdictionLabel = userThana?.name ?? 'Assigned Thana';
    activeTab = policeTab;
    onSelectTab = (id) => setPoliceTab(id as PoliceTab);
    navItems = [
      {
        id: 'cases',
        label: 'Assigned Cases',
        shortLabel: 'Cases',
        icon: FileWarning,
        badgeCount: data.cases.filter((c) => c.status !== 'Resolved').length,
      },
      {
        id: 'sos',
        label: 'Live SOS Dispatch',
        shortLabel: 'SOS',
        icon: Radio,
        badgeCount: activeSosCount,
      },
      { id: 'heatmap', label: 'Thana Heatmap', shortLabel: 'Map', icon: Map },
    ];
  } else if (user.role === 'DNCRP') {
    roleLabel = 'DNCRP Officer';
    jurisdictionLabel = `${userDistrict?.name ?? 'Assigned'} District`;
    activeTab = dncrpTab;
    onSelectTab = (id) => setDncrpTab(id as DncrpTab);
    navItems = [
      {
        id: 'complaints',
        label: 'Complaints Queue',
        shortLabel: 'Queue',
        icon: ShoppingBag,
        badgeCount: data.complaints.filter((c) => c.status !== 'Resolved').length,
      },
      { id: 'analytics', label: 'District Analytics', shortLabel: 'Stats', icon: BarChart3 },
    ];
  } else {
    roleLabel = 'National Admin';
    jurisdictionLabel = 'Bangladesh National Command';
    activeTab = adminTab;
    onSelectTab = (id) => setAdminTab(id as AdminTab);
    navItems = [
      { id: 'overview', label: 'National KPIs', shortLabel: 'KPIs', icon: Activity },
      { id: 'heatmap', label: 'Crime Heatmap', shortLabel: 'Map', icon: Map },
      { id: 'intelligence', label: 'AI Intelligence', shortLabel: 'AI', icon: BrainCircuit },
      { id: 'jurisdictions', label: 'Thanas & Roles', shortLabel: 'Roles', icon: Building2 },
      { id: 'audit', label: 'Audit & Export', shortLabel: 'Audit', icon: ScrollText },
    ];
  }

  return (
    <>
      <AppShell
        user={user}
        roleLabel={roleLabel}
        jurisdictionLabel={jurisdictionLabel}
        navItems={navItems}
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        onLogout={handleLogout}
        onSecretAdminTrigger={() => setAdminModalOpen(true)}
        onQuickSos={user.role === 'CITIZEN' ? () => setSosModalOpen(true) : undefined}
        activeSosCount={activeSosCount}
      >
        {user.role === 'CITIZEN' && (
          <CitizenPortal
            user={user}
            activeTab={citizenTab}
            onChangeTab={setCitizenTab}
            districts={data.districts}
            thanas={data.thanas}
            bstiProducts={data.bstiProducts}
            cases={data.cases}
            complaints={data.complaints}
            sosAlerts={data.sosAlerts}
            crimePrefill={crimePrefill}
            complaintPrefill={complaintPrefill}
            onClearCrimePrefill={() => setCrimePrefill(null)}
            onClearComplaintPrefill={() => setComplaintPrefill(null)}
            onApplyComplaintPrefill={(payload) => setComplaintPrefill(payload)}
            onRefresh={loadWorkspace}
            sosModalOpen={sosModalOpen}
            onOpenSosModal={() => setSosModalOpen(true)}
            onCloseSosModal={() => setSosModalOpen(false)}
          />
        )}

        {user.role === 'POLICE' && (
          <PoliceDashboard
            user={user}
            thana={userThana}
            thanas={data.thanas}
            activeTab={policeTab}
            cases={data.cases}
            sosAlerts={data.sosAlerts}
            intelReports={data.intelReports ?? []}
            onRefresh={loadWorkspace}
          />
        )}

        {user.role === 'DNCRP' && (
          <DncrpDashboard
            district={userDistrict}
            activeTab={dncrpTab}
            complaints={data.complaints}
            onRefresh={loadWorkspace}
          />
        )}

        {user.role === 'ADMIN' && (
          <AdminDashboard
            activeTab={adminTab}
            districts={data.districts}
            thanas={data.thanas}
            cases={data.cases}
            complaints={data.complaints}
            sosAlerts={data.sosAlerts}
            users={data.users ?? []}
            auditLogs={data.auditLogs ?? []}
            intelReports={data.intelReports ?? []}
            onRefresh={loadWorkspace}
          />
        )}
      </AppShell>

      {user.role === 'CITIZEN' && (
        <SentinelPrimeDrawer onPrefill={handleSentinelPrimePrefill} />
      )}

      {/* Hidden Admin Switch Modal accessible from anywhere via Ctrl+Alt+A or 5 logo taps */}
      <ModalSheet
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        title="National Admin Authentication"
        subtitle="Restricted national command access"
      >
        <form onSubmit={handleInAppAdminLogin} className="space-y-4">
          {inAppAdminErr && (
            <div role="alert" className="rounded-lg border border-white/40 bg-[#141414] p-3 text-xs">
              {inAppAdminErr}
            </div>
          )}
          <div>
            <label htmlFor="inapp-admin-email" className="block text-xs font-medium text-[#D4D4D4]">
              Admin Email
            </label>
            <input
              id="inapp-admin-email"
              type="email"
              required
              value={inAppAdminEmail}
              onChange={(e) => setInAppAdminEmail(e.target.value)}
              placeholder="admin@sentinelx.gov.bd"
              className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white focus:border-white focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="inapp-admin-pw" className="block text-xs font-medium text-[#D4D4D4]">
              Passcode
            </label>
            <input
              id="inapp-admin-pw"
              type="password"
              required
              value={inAppAdminPw}
              onChange={(e) => setInAppAdminPw(e.target.value)}
              placeholder="Enter admin password"
              className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white focus:border-white focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdminModalOpen(false)}
              className="rounded-lg border border-[#262626] px-4 py-2 text-xs font-medium text-[#A3A3A3] hover:border-white hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={inAppAdminBusy}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              {inAppAdminBusy ? 'Verifying...' : 'Authorize Command'}
            </button>
          </div>
        </form>
      </ModalSheet>
    </>
  );
}
