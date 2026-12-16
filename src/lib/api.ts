import type {
  BootstrapPayload,
  ConsumerComplaint,
  CrimeCase,
  CrimeIntelReport,
  PrefillPayload,
  SosAlert,
  Thana,
  User,
} from '../shared/types';

// Keep JWT Bearer token strictly in memory (never localStorage/sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'SentinelX',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };

  if (inMemoryToken) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) errMsg = errBody.error;
    } catch {
      // ignore non-JSON errors
    }
    throw new Error(errMsg);
  }

  return (await res.json()) as T;
}

export const api = {
  getOAuthProviders: () =>
    apiRequest<{ google: boolean; facebook: boolean; x: boolean }>('/api/auth/providers'),

  session: () =>
    apiRequest<{ authenticated: boolean; user: User | null; token: string | null }>(
      '/api/auth/session',
    ),

  me: () => apiRequest<{ user: User; token: string }>('/api/auth/me'),

  login: (identifier: string, password: string, requireAdmin = false) =>
    apiRequest<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, requireAdmin }),
    }),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    nid: string;
    phone?: string;
    districtId?: string;
    thanaId?: string;
  }) =>
    apiRequest<{ user: User; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetPassword: (payload: { email: string; nid: string; newPassword: string }) =>
    apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    apiRequest<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  initSocialOAuth: (provider: 'google' | 'facebook' | 'x') =>
    apiRequest<{ mode: 'oauth' | 'simulated'; provider: string; url?: string; message?: string }>(
      `/api/auth/${provider}`,
    ),

  simulateSocialOAuth: (payload: {
    provider: 'google' | 'facebook' | 'x';
    name: string;
    email: string;
  }) =>
    apiRequest<{ user: User; token: string }>('/api/auth/oauth/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bootstrap: () => apiRequest<BootstrapPayload>('/api/bootstrap'),

  createCase: (payload: Record<string, unknown>) =>
    apiRequest<{ case: CrimeCase }>('/api/cases', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCase: (id: string, payload: Record<string, unknown>) =>
    apiRequest<{ case: CrimeCase }>(`/api/cases/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  createComplaint: (payload: Record<string, unknown>) =>
    apiRequest<{ complaint: ConsumerComplaint }>('/api/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateComplaint: (id: string, payload: Record<string, unknown>) =>
    apiRequest<{ complaint: ConsumerComplaint }>(`/api/complaints/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  createSos: (payload: {
    landmark: string;
    note?: string;
    lat: number;
    lng: number;
    thanaId?: string;
  }) =>
    apiRequest<{ sos: SosAlert }>('/api/sos', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSos: (id: string, status: SosAlert['status']) =>
    apiRequest<{ sos: SosAlert }>(`/api/sos/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  createThana: (payload: {
    name: string;
    districtId: string;
    stationCode: string;
    address: string;
    lat: number;
    lng: number;
    dutyPhone: string;
  }) =>
    apiRequest<{ thana: Thana }>('/api/admin/thanas', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUserRole: (
    id: string,
    payload: { role: User['role']; districtId?: string; thanaId?: string },
  ) =>
    apiRequest<{ user: User }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  generateCrimeIntelligence: (payload: {
    districtId: string;
    thanaId: string;
    weather: string;
    dayOfWeek: string;
    date: string;
    timeSlot: string;
  }) =>
    apiRequest<{ report: CrimeIntelReport }>('/api/ai/crime-intelligence', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  askSentinelPrime: (payload: {
    message: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
  }) =>
    apiRequest<{
      reply: string;
      matchedRecord?: {
        kind: 'CASE' | 'COMPLAINT' | 'SOS';
        id: string;
        title: string;
        status: string;
        assignedOfficer: string;
        latestUpdate?: string;
      };
      prefillAction?: PrefillPayload;
    }>('/api/ai/sentinel-prime', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  downloadCsv: async (type: 'cases' | 'complaints' | 'logs') => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'SentinelX',
    };
    if (inMemoryToken) {
      headers['Authorization'] = `Bearer ${inMemoryToken}`;
    }
    const res = await fetch(`/api/admin/export-csv?type=${encodeURIComponent(type)}`, {
      headers,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('CSV export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sentinelx-${type}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
