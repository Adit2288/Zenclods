import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import { validateBangladeshNid } from '../shared/logic';
import type { User } from '../shared/types';
import { AnimatedBackground } from './AnimatedBackground';
import { ModalSheet, SentinelLogo } from './MonochromePrimitives';

interface AuthScreenProps {
  onAuthenticated: (user: User, token: string) => void;
  adminModalOpen: boolean;
  onOpenAdminModal: () => void;
  onCloseAdminModal: () => void;
}

type AuthTab = 'login' | 'register' | 'reset';
type SocialProvider = 'google' | 'facebook' | 'x';

const SIMULATED_PROFILES: Record<
  SocialProvider,
  Array<{ name: string; email: string; subtitle: string }>
> = {
  google: [
    { name: 'Tanvir Ahmed', email: 'citizen@sentinelx.bd', subtitle: 'Verified Citizen · Dhaka' },
    {
      name: 'Faridul Islam',
      email: 'faridul.islam@gmail.com',
      subtitle: 'New Google Citizen Account',
    },
  ],
  facebook: [
    {
      name: 'Nusrat Jahan',
      email: 'nusrat.jahan@sentinelx.bd',
      subtitle: 'Verified Citizen · Chattogram',
    },
    {
      name: 'Sadia Afrin',
      email: 'sadia.afrin@facebook.bd',
      subtitle: 'New Facebook Citizen Account',
    },
  ],
  x: [
    {
      name: 'Arifur Rahman',
      email: 'arifur.bd@x.sentinelx.bd',
      subtitle: '@arifur_dhaka · X Verified',
    },
    { name: 'Tanvir Ahmed', email: 'citizen@sentinelx.bd', subtitle: 'Existing Citizen · Dhaka' },
  ],
};

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function FacebookMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path
        fill="#FFFFFF"
        d="M16.67 15.47l.53-3.47h-3.33V9.75c0-.95.47-1.88 1.96-1.88h1.52V4.92s-1.38-.24-2.7-.24c-2.75 0-4.55 1.67-4.55 4.69V12H7.05v3.47h3.05V24c.61.1 1.24.15 1.88.15.65 0 1.28-.05 1.89-.15v-8.53h2.8z"
      />
    </svg>
  );
}

function XMark() {
  return (
    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-white text-black">
      <svg viewBox="0 0 24 24" className="h-3 w-3 fill-current" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    </span>
  );
}

function ProviderLogo({ provider }: { provider: SocialProvider }) {
  if (provider === 'google') return <GoogleMark />;
  if (provider === 'facebook') return <FacebookMark />;
  return <XMark />;
}

export function AuthScreen({
  onAuthenticated,
  adminModalOpen,
  onOpenAdminModal,
  onCloseAdminModal,
}: AuthScreenProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [nid, setNid] = useState('');
  const [phone, setPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Simulated OAuth Account Picker state (used when OAuth env secrets are not yet configured)
  const [simProvider, setSimProvider] = useState<SocialProvider | null>(null);
  const [oauthBusy, setOauthBusy] = useState<SocialProvider | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  // Hidden Admin Login Modal state
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);

  const stopPopupPoll = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      stopPopupPoll();
      popupRef.current = null;
      setOauthBusy(null);

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        try {
          const session = await api.me();
          setAuthToken(session.token);
          onAuthenticated(session.user, session.token);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to finalize OAuth session.');
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        setError(event.data.error || 'OAuth authentication failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPopupPoll();
    };
  }, [onAuthenticated]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await api.login(identifier, password, false);
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const nidCheck = validateBangladeshNid(nid);
    if (!nidCheck.valid) {
      setError(nidCheck.reason || 'Invalid Bangladesh NID format.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.register({
        name,
        email,
        password,
        nid: nidCheck.normalized,
        phone,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await api.resetPassword({ email, nid, newPassword });
      setInfo(res.message);
      setTab('login');
      setIdentifier(email);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(demoEmail, demoPassword, false);
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSocialClick = async (provider: SocialProvider) => {
    setError(null);
    setOauthBusy(provider);
    try {
      const init = await api.initSocialOAuth(provider);
      if (init.mode === 'simulated' || !init.url) {
        setOauthBusy(null);
        setSimProvider(provider);
        return;
      }

      const popup = window.open(init.url, `sx_oauth_${provider}`, 'width=560,height=680');
      if (!popup) {
        setOauthBusy(null);
        setError('Please allow popups for Zenclods to complete social sign-in.');
        return;
      }
      popupRef.current = popup;
      stopPopupPoll();
      pollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPopupPoll();
        popupRef.current = null;
        setOauthBusy(null);
        try {
          const session = await api.me();
          setAuthToken(session.token);
          onAuthenticated(session.user, session.token);
        } catch {
          // User closed popup without finishing
        }
      }, 500);
    } catch (err) {
      setOauthBusy(null);
      setError(err instanceof Error ? err.message : 'Could not initiate social sign-in.');
    }
  };

  const handleSimulatedPick = async (profile: { name: string; email: string }) => {
    if (!simProvider) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.simulateSocialOAuth({
        provider: simProvider,
        name: profile.name,
        email: profile.email,
      });
      setSimProvider(null);
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OAuth session minting failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setAdminLoading(true);
    try {
      const res = await api.login(adminEmail, adminPassword, true);
      setAuthToken(res.token);
      onCloseAdminModal();
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Invalid administrative credentials.');
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-black text-white">
      <AnimatedBackground variant="hero" />
      <div className="relative z-10 mx-auto grid min-h-screen max-w-7xl lg:grid-cols-12">
        {/* Left Editorial Command Column (Desktop) */}
        <div className="flex flex-col justify-between border-b border-[#1F1F1F] px-6 py-8 lg:col-span-6 lg:border-b-0 lg:border-r lg:px-12 lg:py-12">
          <div className="flex items-center justify-between">
            <SentinelLogo size="lg" onSecretAdminTrigger={onOpenAdminModal} />
            <span className="font-mono text-xs text-[#737373]">Bangladesh · 999 / 16121</span>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="my-10 lg:my-0"
          >
            <p className="text-xs font-medium text-[#8A8A8A]">
              Public Safety · Consumer Rights · Emergency Dispatch
            </p>
            <h1 className="mt-4 max-w-xl text-3xl font-bold tracking-tight text-white sm:text-5xl sm:leading-[1.08]">
              Unified civic protection across Bangladesh.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#A3A3A3] sm:text-base">
              File Thana-routed Crime Reports and General Diaries, trigger one-tap Emergency SOS,
              verify BSTI product MRPs against retail prices, and submit DNCRP complaints on one
              monochrome command platform.
            </p>

            <div className="mt-8 grid grid-cols-3 gap-4 border-t border-[#1F1F1F] pt-6">
              <div>
                <p className="font-mono text-xl font-semibold text-white tabular-nums">4</p>
                <p className="mt-1 text-xs text-[#737373]">Active Districts</p>
              </div>
              <div>
                <p className="font-mono text-xl font-semibold text-white tabular-nums">9</p>
                <p className="mt-1 text-xs text-[#737373]">Connected Thanas</p>
              </div>
              <div>
                <p className="font-mono text-xl font-semibold text-white tabular-nums">24/7</p>
                <p className="mt-1 text-xs text-[#737373]">SOS & AI Triage</p>
              </div>
            </div>
          </motion.div>

          <div className="hidden items-center justify-between border-t border-[#1F1F1F] pt-6 text-xs text-[#737373] lg:flex">
            <span>Dhaka · Chattogram · Sylhet · Rajshahi</span>
            <span>JWT &amp; BCrypt Protected</span>
          </div>
        </div>

        {/* Right Auth Panel */}
        <div className="flex flex-col justify-center px-6 py-10 lg:col-span-6 lg:px-14">
          <div className="mx-auto w-full max-w-md">
            {/* Segmented Mode Switcher */}
            <div className="mb-6 grid grid-cols-3 gap-1 rounded-xl border border-[#1F1F1F] bg-[#0A0A0A] p-1">
              {(
                [
                  { id: 'login', label: 'Sign In' },
                  { id: 'register', label: 'Register NID' },
                  { id: 'reset', label: 'Reset Key' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setError(null);
                    setInfo(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    tab === item.id
                      ? 'bg-white text-black'
                      : 'text-[#A3A3A3] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-white/40 bg-[#141414] px-4 py-3 text-xs text-white"
              >
                {error}
              </div>
            )}
            {info && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-[#333333] bg-[#0D0D0D] px-4 py-3 text-xs text-[#E5E5E5]"
              >
                {info}
              </div>
            )}

            <AnimatePresence mode="wait">
              {tab === 'login' && (
                <motion.form
                  key="login-form"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleLoginSubmit}
                  className="space-y-4 rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-white">Sign in to Zenclods</h2>
                    <p className="mt-1 text-xs text-[#8A8A8A]">
                      Use your NID or registered email address.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="login-identifier" className="block text-xs font-medium text-[#D4D4D4]">
                      Email or Bangladesh NID
                    </label>
                    <input
                      id="login-identifier"
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="citizen@sentinelx.bd or 1996269104"
                      className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-xs font-medium text-[#D4D4D4]">
                      Password
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-black transition-transform active:scale-[0.98] hover:bg-[#E5E5E5] disabled:opacity-50"
                  >
                    {loading ? 'Authenticating...' : 'Sign In'}
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {/* Social Sign-In Buttons (Google, Facebook, X) */}
                  <div className="relative py-2">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-[#1F1F1F]" />
                    </div>
                    <div className="relative flex justify-center">
                      <span className="bg-[#0A0A0A] px-3 text-[11px] text-[#737373]">
                        Or continue with social identity
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5">
                    <button
                      type="button"
                      disabled={oauthBusy !== null}
                      onClick={() => handleSocialClick('google')}
                      className="flex items-center justify-center gap-2.5 rounded-lg border border-[#262626] bg-black px-4 py-2.5 text-xs font-medium text-white transition-colors hover:border-white hover:bg-[#121212] disabled:opacity-50"
                    >
                      <GoogleMark />
                      <span>
                        {oauthBusy === 'google' ? 'Connecting Google...' : 'Continue with Google'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={oauthBusy !== null}
                      onClick={() => handleSocialClick('facebook')}
                      className="flex items-center justify-center gap-2.5 rounded-lg border border-[#262626] bg-black px-4 py-2.5 text-xs font-medium text-white transition-colors hover:border-white hover:bg-[#121212] disabled:opacity-50"
                    >
                      <FacebookMark />
                      <span>
                        {oauthBusy === 'facebook'
                          ? 'Connecting Facebook...'
                          : 'Continue with Facebook'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={oauthBusy !== null}
                      onClick={() => handleSocialClick('x')}
                      className="flex items-center justify-center gap-2.5 rounded-lg border border-[#262626] bg-black px-4 py-2.5 text-xs font-medium text-white transition-colors hover:border-white hover:bg-[#121212] disabled:opacity-50"
                    >
                      <XMark />
                      <span>
                        {oauthBusy === 'x' ? 'Connecting X...' : 'Continue with X (Twitter)'}
                      </span>
                    </button>
                  </div>
                </motion.form>
              )}

              {tab === 'register' && (
                <motion.form
                  key="register-form"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleRegisterSubmit}
                  className="space-y-3.5 rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-white">Citizen NID Registration</h2>
                    <p className="mt-1 text-xs text-[#8A8A8A]">
                      Supports 10-digit Smart NID, 13-digit, or 17-digit Bangladesh NID.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-medium text-[#D4D4D4]">
                      Full Name (as on NID)
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g., Mashrur Chowdhury"
                      className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-nid" className="block text-xs font-medium text-[#D4D4D4]">
                        NID Number
                      </label>
                      <input
                        id="reg-nid"
                        type="text"
                        required
                        value={nid}
                        onChange={(e) => setNid(e.target.value)}
                        placeholder="10, 13, or 17 digits"
                        className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-phone" className="block text-xs font-medium text-[#D4D4D4]">
                        Mobile Number
                      </label>
                      <input
                        id="reg-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="017XX-XXXXXX"
                        className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-medium text-[#D4D4D4]">
                      Email Address
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-medium text-[#D4D4D4]">
                      Password
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-black transition-transform active:scale-[0.98] hover:bg-[#E5E5E5] disabled:opacity-50"
                  >
                    <UserCheck className="h-4 w-4" />
                    {loading ? 'Verifying NID...' : 'Verify NID & Create Account'}
                  </button>
                </motion.form>
              )}

              {tab === 'reset' && (
                <motion.form
                  key="reset-form"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleResetSubmit}
                  className="space-y-4 rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-6"
                >
                  <div>
                    <h2 className="text-lg font-semibold text-white">Reset Citizen Password</h2>
                    <p className="mt-1 text-xs text-[#8A8A8A]">
                      Confirm your registered email and NID number to set a new password.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="reset-email" className="block text-xs font-medium text-[#D4D4D4]">
                      Registered Email
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="citizen@sentinelx.bd"
                      className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reset-nid" className="block text-xs font-medium text-[#D4D4D4]">
                      Registered NID
                    </label>
                    <input
                      id="reset-nid"
                      type="text"
                      required
                      value={nid}
                      onChange={(e) => setNid(e.target.value)}
                      placeholder="1996269104"
                      className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reset-newpw" className="block text-xs font-medium text-[#D4D4D4]">
                      New Password
                    </label>
                    <input
                      id="reset-newpw"
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="mt-1 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-black transition-transform active:scale-[0.98] hover:bg-[#E5E5E5] disabled:opacity-50"
                  >
                    <KeyRound className="h-4 w-4" />
                    {loading ? 'Updating...' : 'Update Password'}
                  </button>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Quick Demo Role Access (Citizen, Police Gulshan, DNCRP Dhaka — NEVER Admin) */}
            <div className="mt-6 rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-4">
              <p className="text-xs font-medium text-[#A3A3A3]">Quick Portal Demo Access</p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin('citizen@sentinelx.bd', 'citizen123')}
                  className="rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-left transition-colors hover:border-white"
                >
                  <span className="block text-xs font-semibold text-white">Citizen</span>
                  <span className="mt-0.5 block text-[11px] text-[#737373]">Tanvir · Dhaka</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin('police.gulshan@sentinelx.gov.bd', 'police123')}
                  className="rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-left transition-colors hover:border-white"
                >
                  <span className="block text-xs font-semibold text-white">Police Officer</span>
                  <span className="mt-0.5 block text-[11px] text-[#737373]">Gulshan Thana</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin('dncrp.dhaka@sentinelx.gov.bd', 'dncrp123')}
                  className="rounded-lg border border-[#262626] bg-black px-3 py-2.5 text-left transition-colors hover:border-white"
                >
                  <span className="block text-xs font-semibold text-white">DNCRP Officer</span>
                  <span className="mt-0.5 block text-[11px] text-[#737373]">Dhaka District</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Simulated OAuth Account Picker Modal (Preview Fallback when OAuth secrets aren't set) */}
      <ModalSheet
        open={simProvider !== null}
        onClose={() => setSimProvider(null)}
        title={
          simProvider
            ? `Continue with ${simProvider === 'x' ? 'X (Twitter)' : simProvider.charAt(0).toUpperCase() + simProvider.slice(1)}`
            : 'Social Sign-In'
        }
        subtitle="Preview mode OAuth picker · Mints a genuine server-signed Zenclods JWT session"
      >
        {simProvider && (
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 rounded-xl border border-[#1F1F1F] bg-black px-3.5 py-2.5 text-xs text-[#D4D4D4]">
              <ProviderLogo provider={simProvider} />
              <span>
                Select a{' '}
                <strong className="text-white">
                  {simProvider === 'x'
                    ? 'X (Twitter)'
                    : simProvider.charAt(0).toUpperCase() + simProvider.slice(1)}
                </strong>{' '}
                account to sign in
              </span>
            </div>
            {SIMULATED_PROFILES[simProvider].map((profile) => (
              <button
                key={profile.email}
                type="button"
                disabled={loading}
                onClick={() => handleSimulatedPick(profile)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#262626] bg-black p-4 text-left transition-colors hover:border-white"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ProviderLogo provider={simProvider} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{profile.name}</p>
                    <p className="truncate font-mono text-xs text-[#A3A3A3]">{profile.email}</p>
                    <p className="mt-1 text-[11px] text-[#737373]">{profile.subtitle}</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-white" />
              </button>
            ))}
            <p className="pt-1 text-[11px] leading-relaxed text-[#737373]">
              Configure real OAuth Client IDs and Secrets in Settings &gt; Secrets to enable live
              external provider redirects.
            </p>
          </div>
        )}
      </ModalSheet>

      {/* HIDDEN NATIONAL ADMIN AUTH MODAL (Triggered ONLY via Ctrl+Alt+A or 5 logo clicks) */}
      <ModalSheet
        open={adminModalOpen}
        onClose={onCloseAdminModal}
        title="National Admin Authentication"
        subtitle="Restricted national command clearance · Server JWT verified"
      >
        <form onSubmit={handleAdminSubmit} className="space-y-4">
          {adminError && (
            <div
              role="alert"
              className="rounded-lg border border-white/40 bg-[#141414] px-3.5 py-2.5 text-xs text-white"
            >
              {adminError}
            </div>
          )}
          <div>
            <label htmlFor="admin-email" className="block text-xs font-medium text-[#D4D4D4]">
              Admin Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@sentinelx.gov.bd"
              className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="block text-xs font-medium text-[#D4D4D4]">
              Passcode
            </label>
            <input
              id="admin-password"
              type="password"
              required
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Enter admin password"
              className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCloseAdminModal}
              className="rounded-lg border border-[#262626] px-4 py-2 text-xs font-medium text-[#A3A3A3] hover:border-white hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adminLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              {adminLoading ? 'Verifying...' : 'Authorize Command'}
            </button>
          </div>
          <div className="flex items-center gap-2 border-t border-[#1F1F1F] pt-3 text-[11px] text-[#737373]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#A3A3A3]" />
            <span>Audit logging active for all administrative authentication attempts.</span>
          </div>
        </form>
      </ModalSheet>
    </div>
  );
}
