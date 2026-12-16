import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import {
  autoAssignDncrpOfficer,
  autoAssignPoliceOfficer,
  buildCsvDocument,
  calculateOverpricing,
  crimeTypeToPrefix,
  findNearestThana,
  generateTrackingId,
  validateBangladeshNid,
} from './src/shared/logic.ts';
import type {
  CaseStatus,
  ComplaintStatus,
  ConsumerComplaint,
  CrimeCase,
  EvidenceItem,
  RewardStatus,
  SosAlert,
  SosStatus,
  StoredUser,
  User,
  UserRole,
} from './src/shared/types.ts';
import { appendAuditLog, loadDb, saveDb, toPublicUser } from './server/store.ts';
import {
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  getOAuthProviderConfig,
  getProviderCallbackPath,
  getRedirectUri,
  isAllowedOrigin,
  renderOAuthCallbackHtml,
  type SocialProvider,
} from './server/oauth.ts';
import { generateCrimeIntelligenceReport, runSentinelPrimeAssistant } from './server/gemini.ts';

// Runtime JWT secret: prefer process.env.JWT_SECRET, fallback to per-boot CSPRNG secret
const JWT_SECRET = process.env['JWT_SECRET']?.trim() || crypto.randomBytes(32).toString('hex');
const JWT_EXPIRES_IN = '7d';

interface JwtPayload {
  sub: string;
  role: UserRole;
  email: string;
  thanaId?: string;
  districtId?: string;
}

interface AuthedRequest extends Request {
  authUser?: User;
  authViaCookie?: boolean;
}

const ALLOWED_EVIDENCE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

function signUserToken(user: User): string {
  const payload: JwtPayload = {
    sub: user.id,
    role: user.role,
    email: user.email,
    thanaId: user.thanaId,
    districtId: user.districtId,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function getCookieBaseOptions(req: Request, cookiePath = '/') {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: cookiePath,
  };
}

function setSessionCookie(req: Request, res: Response, token: string) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...getCookieBaseOptions(req, '/'),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function extractToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const { token, viaCookie } = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  // Enforce CSRF check on cookie-authenticated mutations
  if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'SentinelX';
    const validOrigin = isAllowedOrigin(req.headers.origin, req.headers.host);
    if (!hasCustomHeader && !validOrigin) {
      res.status(403).json({ error: 'Forbidden cross-origin mutation.' });
      return;
    }
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    const db = loadDb();
    const user = db.users.find((u) => u.id === decoded.sub);
    if (!user) {
      res.status(401).json({ error: 'Session user no longer exists.' });
      return;
    }
    req.authUser = toPublicUser(user);
    req.authViaCookie = viaCookie;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired JWT token.' });
  }
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Insufficient role permissions for this resource.' });
      return;
    }
    next();
  };
}

function sanitizeEvidenceList(raw: unknown): EvidenceItem[] {
  if (!Array.isArray(raw)) return [];
  const valid: EvidenceItem[] = [];
  for (const item of raw.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const mime = typeof rec.mimeType === 'string' ? rec.mimeType : '';
    const dataUrl = typeof rec.dataUrl === 'string' ? rec.dataUrl : '';
    const name = typeof rec.name === 'string' ? rec.name.slice(0, 120) : 'evidence';
    const size = typeof rec.size === 'number' ? rec.size : 0;
    if (!ALLOWED_EVIDENCE_MIMES.has(mime)) continue;
    if (!dataUrl.startsWith(`data:${mime};base64,`)) continue;
    if (dataUrl.length > 3_000_000) continue;
    valid.push({
      id: `ev-${crypto.randomBytes(4).toString('hex')}`,
      name,
      mimeType: mime,
      size,
      dataUrl,
      uploadedAt: new Date().toISOString(),
    });
  }
  return valid;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '8mb' }));
app.use(cookieParser());

// Initialize database on startup
loadDb();

// --- AUTH ROUTES ---

app.get('/api/auth/providers', (_req, res) => {
  res.json({
    google: getOAuthProviderConfig('google').configured,
    facebook: getOAuthProviderConfig('facebook').configured,
    x: getOAuthProviderConfig('x').configured,
  });
});

app.get('/api/auth/session', (req, res) => {
  const { token } = extractToken(req);
  if (!token) {
    res.json({ authenticated: false, user: null, token: null });
    return;
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    const db = loadDb();
    const user = db.users.find((u) => u.id === decoded.sub);
    if (!user) {
      res.json({ authenticated: false, user: null, token: null });
      return;
    }
    const pubUser = toPublicUser(user);
    res.json({ authenticated: true, user: pubUser, token: signUserToken(pubUser) });
  } catch {
    res.json({ authenticated: false, user: null, token: null });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const token = signUserToken(req.authUser!);
  res.json({ user: req.authUser, token });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, nid, phone, districtId, thanaId } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'A valid email address is required.' });
    return;
  }
  if (typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  if (typeof nid !== 'string') {
    res.status(400).json({ error: 'Bangladesh NID is required.' });
    return;
  }
  const nidCheck = validateBangladeshNid(nid);
  if (!nidCheck.valid) {
    res.status(400).json({ error: nidCheck.reason || 'Invalid NID format.' });
    return;
  }

  const db = loadDb();
  const normalizedEmail = email.trim().toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  if (db.users.some((u) => u.nid === nidCheck.normalized)) {
    res.status(409).json({ error: 'This NID is already registered.' });
    return;
  }

  const newUser: StoredUser = {
    id: `u-cit-${crypto.randomBytes(4).toString('hex')}`,
    name: name.trim(),
    email: normalizedEmail,
    nid: nidCheck.normalized,
    phone: typeof phone === 'string' ? phone.trim() : '',
    role: 'CITIZEN',
    provider: 'LOCAL',
    districtId: typeof districtId === 'string' && districtId ? districtId : 'dist-dhaka',
    thanaId: typeof thanaId === 'string' && thanaId ? thanaId : 'th-gulshan',
    createdAt: new Date().toISOString(),
    passwordHash: bcrypt.hashSync(password, 8),
  };

  db.users.push(newUser);
  saveDb();

  const pubUser = toPublicUser(newUser);
  const token = signUserToken(pubUser);
  setSessionCookie(req, res, token);

  appendAuditLog({
    actorId: pubUser.id,
    actorName: pubUser.name,
    actorRole: pubUser.role,
    action: 'CITIZEN_REGISTERED',
    targetType: 'AUTH',
    targetId: pubUser.id,
    details: `Registered citizen account with verified NID (${nidCheck.normalized.slice(0, 4)}******).`,
  });

  res.status(201).json({ user: pubUser, token });
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, password, requireAdmin } = req.body ?? {};
  if (typeof identifier !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email/NID and password are required.' });
    return;
  }
  const db = loadDb();
  const cleaned = identifier.trim().toLowerCase();
  const digitsOnly = identifier.replace(/[\s-]/g, '');

  const found = db.users.find(
    (u) => u.email.toLowerCase() === cleaned || (u.nid && u.nid === digitsOnly),
  );
  if (!found || !bcrypt.compareSync(password, found.passwordHash)) {
    res.status(401).json({ error: 'Invalid credentials. Please verify your email/NID and password.' });
    return;
  }
  if (requireAdmin && found.role !== 'ADMIN') {
    res.status(403).json({ error: 'Administrative clearance required.' });
    return;
  }

  const pubUser = toPublicUser(found);
  const token = signUserToken(pubUser);
  setSessionCookie(req, res, token);

  appendAuditLog({
    actorId: pubUser.id,
    actorName: pubUser.name,
    actorRole: pubUser.role,
    action: requireAdmin ? 'ADMIN_JWT_LOGIN' : 'USER_JWT_LOGIN',
    targetType: 'AUTH',
    targetId: pubUser.id,
    details: `${pubUser.role} session issued via JWT.`,
  });

  res.json({ user: pubUser, token });
});

app.post('/api/auth/reset-password', (req, res) => {
  const { email, nid, newPassword } = req.body ?? {};
  if (typeof email !== 'string' || typeof nid !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ error: 'Email, registered NID, and new password are required.' });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }
  const db = loadDb();
  const normalizedNid = nid.replace(/[\s-]/g, '');
  const user = db.users.find(
    (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.nid === normalizedNid,
  );
  if (!user) {
    res.status(404).json({ error: 'No citizen account matched that email and NID pair.' });
    return;
  }
  user.passwordHash = bcrypt.hashSync(newPassword, 8);
  saveDb();

  appendAuditLog({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: 'PASSWORD_RESET',
    targetType: 'AUTH',
    targetId: user.id,
    details: 'Citizen password reset completed after NID verification.',
  });

  res.json({ ok: true, message: 'Password updated. You can now sign in with your new password.' });
});

app.post('/api/auth/logout', (req, res) => {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });
  res.json({ ok: true });
});

// --- SOCIAL OAUTH ROUTES (/api/auth/google, /api/auth/facebook, /api/auth/x) ---

function handleOAuthInit(provider: SocialProvider) {
  return (req: Request, res: Response) => {
    const cfg = getOAuthProviderConfig(provider);
    if (!cfg.configured) {
      res.json({
        mode: 'simulated',
        provider,
        message: `${provider.toUpperCase()} OAuth secrets not configured in Settings > Secrets. Use simulated preview picker.`,
      });
      return;
    }

    const { state, nonce, codeChallenge } = createOAuthState(provider);
    res.cookie(OAUTH_STATE_COOKIE, nonce, {
      ...getCookieBaseOptions(req, getProviderCallbackPath(provider)),
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: getRedirectUri(provider),
      response_type: 'code',
      scope: cfg.scope,
      state,
    });

    if (provider === 'x') {
      params.set('code_challenge', codeChallenge);
      params.set('code_challenge_method', 'S256');
    }

    res.json({
      mode: 'oauth',
      provider,
      url: `${cfg.authorizeUrl}?${params.toString()}`,
    });
  };
}

app.get('/api/auth/google', handleOAuthInit('google'));
app.get('/api/auth/facebook', handleOAuthInit('facebook'));
app.get('/api/auth/x', handleOAuthInit('x'));

// OAuth Callbacks for real configured credentials (register with and without trailing slash)
function handleOAuthCallback(provider: SocialProvider) {
  return async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;

    res.clearCookie(
      OAUTH_STATE_COOKIE,
      getCookieBaseOptions(req, getProviderCallbackPath(provider)),
    );

    const stateCheck = consumeOAuthState(provider, state, stateNonce);
    if (error || !code || !stateCheck.valid) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
      return;
    }

    const cfg = getOAuthProviderConfig(provider);
    try {
      const tokenBody = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri(provider),
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
      });
      if (provider === 'x' && stateCheck.codeVerifier) {
        tokenBody.set('code_verifier', stateCheck.codeVerifier);
      }

      const headers: Record<string, string> = {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      };
      if (provider === 'x') {
        headers['Authorization'] = `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64')}`;
      }

      const tokenResp = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers,
        body: tokenBody,
      });
      const tokenData = (await tokenResp.json()) as { access_token?: string; error?: string };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error || 'OAuth token exchange failed');
      }

      const profileResp = await fetch(cfg.userInfoUrl, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profileJson = (await profileResp.json()) as Record<string, any>;

      const profileName =
        profileJson?.name ||
        profileJson?.data?.name ||
        `${provider.toUpperCase()} Citizen`;
      const profileEmail =
        profileJson?.email ||
        `${profileJson?.data?.username || profileJson?.id || crypto.randomBytes(3).toString('hex')}@${provider}.sentinelx.bd`;

      const db = loadDb();
      let user = db.users.find((u) => u.email.toLowerCase() === String(profileEmail).toLowerCase());
      if (!user) {
        user = {
          id: `u-oauth-${crypto.randomBytes(4).toString('hex')}`,
          name: String(profileName),
          email: String(profileEmail).toLowerCase(),
          role: 'CITIZEN',
          provider: provider.toUpperCase() as 'GOOGLE' | 'FACEBOOK' | 'X',
          districtId: 'dist-dhaka',
          thanaId: 'th-gulshan',
          createdAt: new Date().toISOString(),
          passwordHash: bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 8),
        };
        db.users.push(user);
        saveDb();
      }

      const pubUser = toPublicUser(user);
      const jwtToken = signUserToken(pubUser);
      setSessionCookie(req, res, jwtToken);

      appendAuditLog({
        actorId: pubUser.id,
        actorName: pubUser.name,
        actorRole: pubUser.role,
        action: `OAUTH_${provider.toUpperCase()}_LOGIN`,
        targetType: 'AUTH',
        targetId: pubUser.id,
        details: `Issued Zenclods JWT via ${provider.toUpperCase()} OAuth callback.`,
      });

      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error(`OAuth ${provider} callback error:`, err);
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'OAuth exchange failed'));
    }
  };
}

app.get(['/auth/callback/google', '/auth/callback/google/'], handleOAuthCallback('google'));
app.get(['/auth/callback/facebook', '/auth/callback/facebook/'], handleOAuthCallback('facebook'));
app.get(['/auth/callback/x', '/auth/callback/x/'], handleOAuthCallback('x'));

// Simulated OAuth Account Picker endpoint (mints genuine signed SentinelX JWT when provider secrets are not set)
app.post('/api/auth/oauth/simulate', (req, res) => {
  const { provider, name, email } = req.body ?? {};
  if (!['google', 'facebook', 'x'].includes(provider)) {
    res.status(400).json({ error: 'Unsupported OAuth provider.' });
    return;
  }
  if (typeof name !== 'string' || typeof email !== 'string' || !email.includes('@')) {
    res.status(400).json({ error: 'Valid simulated account name and email are required.' });
    return;
  }

  const db = loadDb();
  const normalizedEmail = email.trim().toLowerCase();
  let user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  if (!user) {
    user = {
      id: `u-soc-${crypto.randomBytes(4).toString('hex')}`,
      name: name.trim(),
      email: normalizedEmail,
      nid: `199${Math.floor(1000000 + Math.random() * 8999999)}`,
      phone: '01711-009214',
      role: 'CITIZEN',
      provider: provider.toUpperCase() as 'GOOGLE' | 'FACEBOOK' | 'X',
      districtId: 'dist-dhaka',
      thanaId: 'th-gulshan',
      createdAt: new Date().toISOString(),
      passwordHash: bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 8),
    };
    db.users.push(user);
    saveDb();
  }

  const pubUser = toPublicUser(user);
  const token = signUserToken(pubUser);
  setSessionCookie(req, res, token);

  appendAuditLog({
    actorId: pubUser.id,
    actorName: pubUser.name,
    actorRole: pubUser.role,
    action: `OAUTH_${provider.toUpperCase()}_PREVIEW_JWT`,
    targetType: 'AUTH',
    targetId: pubUser.id,
    details: `Minted genuine Zenclods JWT via ${provider.toUpperCase()} preview picker.`,
  });

  res.json({ user: pubUser, token });
});

// --- BOOTSTRAP DATA ROUTE (Role-Scoped) ---

app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const user = req.authUser!;

  let visibleCases = db.cases;
  let visibleComplaints = db.complaints;
  let visibleSos = db.sosAlerts;

  if (user.role === 'CITIZEN') {
    visibleCases = db.cases.filter((c) => c.citizenId === user.id);
    visibleComplaints = db.complaints.filter((c) => c.citizenId === user.id);
    visibleSos = db.sosAlerts.filter((s) => s.citizenId === user.id);
  } else if (user.role === 'POLICE') {
    visibleCases = db.cases.filter((c) => c.thanaId === user.thanaId);
    visibleComplaints = [];
    visibleSos = db.sosAlerts.filter((s) => s.thanaId === user.thanaId);
  } else if (user.role === 'DNCRP') {
    visibleCases = [];
    visibleComplaints = db.complaints.filter((c) => c.districtId === user.districtId);
    visibleSos = [];
  }

  res.json({
    user,
    districts: db.districts,
    thanas: db.thanas,
    bstiProducts: db.bstiProducts,
    cases: visibleCases,
    complaints: visibleComplaints,
    sosAlerts: visibleSos,
    users: user.role === 'ADMIN' ? db.users.map(toPublicUser) : undefined,
    auditLogs: user.role === 'ADMIN' ? db.auditLogs : undefined,
    intelReports:
      user.role === 'ADMIN' || user.role === 'POLICE' ? db.intelReports : undefined,
    oauthProviders: {
      google: getOAuthProviderConfig('google').configured,
      facebook: getOAuthProviderConfig('facebook').configured,
      x: getOAuthProviderConfig('x').configured,
    },
  });
});

// --- CRIME REPORT & GD ROUTES ---

app.post('/api/cases', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const {
    type,
    category,
    title,
    description,
    districtId,
    thanaId,
    landmark,
    lat,
    lng,
    incidentDate,
    incidentTime,
    evidence,
  } = req.body ?? {};

  if (!['CRIME', 'GD'].includes(type)) {
    res.status(400).json({ error: 'Report type must be CRIME or GD.' });
    return;
  }
  if (typeof title !== 'string' || title.trim().length < 4) {
    res.status(400).json({ error: 'Incident title must be at least 4 characters.' });
    return;
  }
  if (typeof description !== 'string' || description.trim().length < 10) {
    res.status(400).json({ error: 'Incident description must be at least 10 characters.' });
    return;
  }

  const db = loadDb();
  let resolvedThana = db.thanas.find((t) => t.id === thanaId);
  const numLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : undefined;
  const numLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : undefined;

  if (!resolvedThana && numLat !== undefined && numLng !== undefined) {
    resolvedThana = findNearestThana(numLat, numLng, db.thanas)?.thana;
  }
  if (!resolvedThana) {
    resolvedThana = db.thanas.find((t) => t.districtId === districtId) ?? db.thanas[0];
  }

  const publicUsers = db.users.map(toPublicUser);
  const assignedOfficer = autoAssignPoliceOfficer(resolvedThana.id, publicUsers);

  const id = generateTrackingId(crimeTypeToPrefix(type), db.sequences.caseSeq);
  db.sequences.caseSeq += 1;

  const now = new Date().toISOString();
  const newCase: CrimeCase = {
    id,
    type,
    category: typeof category === 'string' && category ? (category as any) : 'Suspicious Activity',
    title: title.trim(),
    description: description.trim(),
    districtId: resolvedThana.districtId,
    thanaId: resolvedThana.id,
    policeStationName: resolvedThana.name,
    landmark: typeof landmark === 'string' && landmark.trim() ? landmark.trim() : resolvedThana.address,
    lat: numLat ?? resolvedThana.lat,
    lng: numLng ?? resolvedThana.lng,
    incidentDate: typeof incidentDate === 'string' && incidentDate ? incidentDate : now.slice(0, 10),
    incidentTime: typeof incidentTime === 'string' && incidentTime ? incidentTime : '18:00',
    citizenId: user.id,
    citizenName: user.name,
    citizenNid: user.nid,
    assignedOfficerId: assignedOfficer?.id ?? 'unassigned',
    assignedOfficerName: assignedOfficer?.name ?? 'Duty Officer',
    status: 'Pending',
    evidence: sanitizeEvidenceList(evidence),
    updates: [
      {
        id: `upd-${crypto.randomBytes(3).toString('hex')}`,
        authorId: user.id,
        authorName: 'Zenclods Auto-Dispatch',
        authorRole: 'ADMIN',
        message: `Automatically routed to ${resolvedThana.name} and assigned to ${assignedOfficer?.name ?? 'Duty Officer'}.`,
        statusAfter: 'Pending',
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  db.cases.unshift(newCase);
  saveDb();

  appendAuditLog({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: type === 'GD' ? 'GD_SUBMITTED' : 'CRIME_REPORT_SUBMITTED',
    targetType: 'CASE',
    targetId: newCase.id,
    details: `Filed ${type} under ${resolvedThana.name} (${newCase.category}).`,
  });

  res.status(201).json({ case: newCase });
});

app.patch('/api/cases/:id', requireAuth, requireRole('POLICE', 'ADMIN'), (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const db = loadDb();
  const target = db.cases.find((c) => c.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }
  if (user.role === 'POLICE' && target.thanaId !== user.thanaId) {
    res.status(403).json({ error: 'Case belongs to another Thana jurisdiction.' });
    return;
  }

  const { status, message, assignedOfficerId } = req.body ?? {};
  const now = new Date().toISOString();

  if (status && ['Pending', 'Under Investigation', 'Resolved'].includes(status)) {
    target.status = status as CaseStatus;
  }
  if (user.role === 'ADMIN' && typeof assignedOfficerId === 'string') {
    const officer = db.users.find((u) => u.id === assignedOfficerId && u.role === 'POLICE');
    if (officer) {
      target.assignedOfficerId = officer.id;
      target.assignedOfficerName = officer.name;
    }
  }
  if (typeof message === 'string' && message.trim().length > 0) {
    target.updates.push({
      id: `upd-${crypto.randomBytes(3).toString('hex')}`,
      authorId: user.id,
      authorName: user.name,
      authorRole: user.role,
      message: message.trim(),
      statusAfter: target.status,
      createdAt: now,
    });
  }
  target.updatedAt = now;
  saveDb();

  appendAuditLog({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: 'CASE_UPDATED',
    targetType: 'CASE',
    targetId: target.id,
    details: `Case status=${target.status}${message ? ` | Note: ${String(message).slice(0, 80)}` : ''}`,
  });

  res.json({ case: target });
});

// --- CONSUMER COMPLAINT (DNCRP) ROUTES ---

app.post('/api/complaints', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const {
    shopName,
    shopAddress,
    districtId,
    productName,
    barcode,
    bstiLicense,
    registeredMrp,
    sellingPrice,
    description,
    evidence,
  } = req.body ?? {};

  if (typeof shopName !== 'string' || shopName.trim().length < 2) {
    res.status(400).json({ error: 'Shop or merchant name is required.' });
    return;
  }
  if (typeof productName !== 'string' || productName.trim().length < 2) {
    res.status(400).json({ error: 'Product name is required.' });
    return;
  }
  const mrpNum = Number(registeredMrp);
  const sellingNum = Number(sellingPrice);
  if (!Number.isFinite(mrpNum) || mrpNum <= 0 || !Number.isFinite(sellingNum) || sellingNum <= 0) {
    res.status(400).json({ error: 'Valid Registered MRP and Selling Price are required.' });
    return;
  }

  const db = loadDb();
  const district = db.districts.find((d) => d.id === districtId) ?? db.districts[0];
  const assignedOfficer = autoAssignDncrpOfficer(district.id, db.users.map(toPublicUser));
  const overpricing = calculateOverpricing(mrpNum, sellingNum);

  const id = generateTrackingId('DN', db.sequences.complaintSeq);
  db.sequences.complaintSeq += 1;
  const now = new Date().toISOString();

  const complaint: ConsumerComplaint = {
    id,
    shopName: shopName.trim(),
    shopAddress: typeof shopAddress === 'string' ? shopAddress.trim() : district.name,
    districtId: district.id,
    districtName: district.name,
    productName: productName.trim(),
    barcode: typeof barcode === 'string' && barcode.trim() ? barcode.trim() : undefined,
    bstiLicense: typeof bstiLicense === 'string' && bstiLicense.trim() ? bstiLicense.trim() : undefined,
    registeredMrp: mrpNum,
    sellingPrice: sellingNum,
    overchargeAmount: Math.max(0, overpricing.differenceBdt),
    overchargePercent: overpricing.percentAboveMrp,
    description:
      typeof description === 'string' && description.trim()
        ? description.trim()
        : `Overpricing reported: sold at BDT ${sellingNum} against MRP BDT ${mrpNum}.`,
    citizenId: user.id,
    citizenName: user.name,
    assignedOfficerId: assignedOfficer?.id ?? 'unassigned',
    assignedOfficerName: assignedOfficer?.name ?? 'District DNCRP Officer',
    status: 'Submitted',
    rewardStatus: overpricing.isOverpriced ? 'Eligible' : 'Pending',
    evidence: sanitizeEvidenceList(evidence),
    updates: [
      {
        id: `cupd-${crypto.randomBytes(3).toString('hex')}`,
        authorId: user.id,
        authorName: 'Zenclods DNCRP Router',
        authorRole: 'ADMIN',
        message: `Assigned to ${assignedOfficer?.name ?? 'District Officer'} (${district.name} District DNCRP).`,
        statusAfter: 'Submitted',
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  db.complaints.unshift(complaint);
  saveDb();

  appendAuditLog({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: 'DNCRP_COMPLAINT_FILED',
    targetType: 'COMPLAINT',
    targetId: complaint.id,
    details: `${complaint.productName} at ${complaint.shopName} (MRP ${mrpNum} vs ${sellingNum} BDT).`,
  });

  res.status(201).json({ complaint });
});

app.patch('/api/complaints/:id', requireAuth, requireRole('DNCRP', 'ADMIN'), (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const db = loadDb();
  const target = db.complaints.find((c) => c.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  if (user.role === 'DNCRP' && target.districtId !== user.districtId) {
    res.status(403).json({ error: 'Complaint belongs to another District.' });
    return;
  }

  const { status, enforcementAction, fineAmountBdt, rewardStatus, message } = req.body ?? {};
  const now = new Date().toISOString();

  if (status && ['Submitted', 'Under Review', 'Action Taken', 'Resolved'].includes(status)) {
    target.status = status as ComplaintStatus;
  }
  if (rewardStatus && ['Pending', 'Eligible', 'Approved', 'Disbursed'].includes(rewardStatus)) {
    target.rewardStatus = rewardStatus as RewardStatus;
  }
  if (typeof enforcementAction === 'string' && enforcementAction.trim()) {
    target.enforcementAction = enforcementAction.trim();
  }
  if (fineAmountBdt !== undefined && Number.isFinite(Number(fineAmountBdt)) && Number(fineAmountBdt) >= 0) {
    target.fineAmountBdt = Number(fineAmountBdt);
  }
  if (typeof message === 'string' && message.trim()) {
    target.updates.push({
      id: `cupd-${crypto.randomBytes(3).toString('hex')}`,
      authorId: user.id,
      authorName: user.name,
      authorRole: user.role,
      message: message.trim(),
      statusAfter: target.status,
      createdAt: now,
    });
  }
  target.updatedAt = now;
  saveDb();

  appendAuditLog({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: 'DNCRP_ENFORCEMENT_UPDATED',
    targetType: 'COMPLAINT',
    targetId: target.id,
    details: `Status=${target.status} | Reward=${target.rewardStatus}${target.fineAmountBdt ? ` | Fine BDT ${target.fineAmountBdt}` : ''}`,
  });

  res.json({ complaint: target });
});

// --- EMERGENCY SOS ROUTES ---

app.post('/api/sos', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const { landmark, note, lat, lng, thanaId } = req.body ?? {};
  const db = loadDb();

  const numLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : 23.7925;
  const numLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : 90.4078;

  const thana =
    db.thanas.find((t) => t.id === thanaId) ??
    findNearestThana(numLat, numLng, db.thanas)?.thana ??
    db.thanas[0];

  const id = generateTrackingId('SOS', db.sequences.sosSeq);
  db.sequences.sosSeq += 1;
  const now = new Date().toISOString();

  const alert: SosAlert = {
    id,
    citizenId: user.id,
    citizenName: user.name,
    citizenPhone: user.phone || '01711-000999',
    districtId: thana.districtId,
    thanaId: thana.id,
    thanaName: thana.name,
    landmark: typeof landmark === 'string' && landmark.trim() ? landmark.trim() : `${thana.name} Vicinity`,
    note:
      typeof note === 'string' && note.trim()
        ? note.trim()
        : 'Immediate police assistance requested via Zenclods Emergency SOS.',
    lat: numLat,
    lng: numLng,
    status: 'Active',
    createdAt: now,
    updatedAt: now,
  };

  db.sosAlerts.unshift(alert);
  saveDb();

  appendAuditLog({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: 'EMERGENCY_SOS_TRIGGERED',
    targetType: 'SOS',
    targetId: alert.id,
    details: `SOS routed to ${thana.name} at ${alert.landmark}.`,
  });

  res.status(201).json({ sos: alert });
});

app.patch('/api/sos/:id', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const db = loadDb();
  const alert = db.sosAlerts.find((s) => s.id === req.params.id);
  if (!alert) {
    res.status(404).json({ error: 'SOS alert not found.' });
    return;
  }

  const { status } = req.body ?? {};
  const validStatuses: SosStatus[] = ['Active', 'Accepted', 'Dispatched', 'Resolved', 'Cancelled'];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: 'Invalid SOS status.' });
    return;
  }

  if (user.role === 'CITIZEN') {
    if (alert.citizenId !== user.id || status !== 'Cancelled') {
      res.status(403).json({ error: 'Citizens can only cancel their own active SOS alerts.' });
      return;
    }
  } else if (user.role === 'POLICE') {
    if (alert.thanaId !== user.thanaId) {
      res.status(403).json({ error: 'SOS alert belongs to another Thana.' });
      return;
    }
    alert.respondingOfficerId = user.id;
    alert.respondingOfficerName = user.name;
  } else if (user.role !== 'ADMIN') {
    res.status(403).json({ error: 'Unauthorized to update SOS status.' });
    return;
  }

  alert.status = status;
  alert.updatedAt = new Date().toISOString();
  saveDb();

  appendAuditLog({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: 'SOS_STATUS_UPDATED',
    targetType: 'SOS',
    targetId: alert.id,
    details: `SOS alert marked ${status}.`,
  });

  res.json({ sos: alert });
});

// --- BSTI PRODUCT LOOKUP ---

app.get('/api/bsti/lookup', requireAuth, (req, res) => {
  const barcode = typeof req.query['barcode'] === 'string' ? req.query['barcode'].trim() : '';
  const db = loadDb();
  if (!barcode) {
    res.json({ products: db.bstiProducts });
    return;
  }
  const product = db.bstiProducts.find((p) => p.barcode === barcode);
  if (!product) {
    res.status(404).json({ error: 'Barcode not found in BSTI registry.' });
    return;
  }
  res.json({ product });
});

// --- NATIONAL ADMIN ROUTES ---

app.post('/api/admin/thanas', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
  const { name, districtId, stationCode, address, lat, lng, dutyPhone } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof districtId !== 'string') {
    res.status(400).json({ error: 'Thana name and district are required.' });
    return;
  }
  const db = loadDb();
  const dist = db.districts.find((d) => d.id === districtId);
  if (!dist) {
    res.status(400).json({ error: 'Selected district does not exist.' });
    return;
  }
  const newThana = {
    id: `th-${crypto.randomBytes(3).toString('hex')}`,
    name: name.trim(),
    districtId: dist.id,
    stationCode:
      typeof stationCode === 'string' && stationCode.trim()
        ? stationCode.trim().toUpperCase()
        : `BD-${Math.floor(100 + Math.random() * 899)}`,
    address: typeof address === 'string' && address.trim() ? address.trim() : `${name.trim()}, ${dist.name}`,
    lat: Number.isFinite(Number(lat)) ? Number(lat) : dist.lat,
    lng: Number.isFinite(Number(lng)) ? Number(lng) : dist.lng,
    dutyPhone: typeof dutyPhone === 'string' && dutyPhone.trim() ? dutyPhone.trim() : '999',
  };
  db.thanas.push(newThana);
  saveDb();

  appendAuditLog({
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'ADMIN',
    action: 'THANA_CREATED',
    targetType: 'JURISDICTION',
    targetId: newThana.id,
    details: `Added ${newThana.name} (${newThana.stationCode}) to ${dist.name}.`,
  });

  res.status(201).json({ thana: newThana });
});

app.patch('/api/admin/users/:id', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
  const db = loadDb();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const { role, districtId, thanaId } = req.body ?? {};
  if (role && ['CITIZEN', 'POLICE', 'DNCRP', 'ADMIN'].includes(role)) {
    user.role = role as UserRole;
  }
  if (typeof districtId === 'string') {
    user.districtId = districtId || undefined;
  }
  if (typeof thanaId === 'string') {
    user.thanaId = thanaId || undefined;
  }
  saveDb();

  appendAuditLog({
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'ADMIN',
    action: 'USER_ROLE_UPDATED',
    targetType: 'USER',
    targetId: user.id,
    details: `Assigned ${user.name} as ${user.role} (District: ${user.districtId || 'N/A'}, Thana: ${user.thanaId || 'N/A'}).`,
  });

  res.json({ user: toPublicUser(user) });
});

app.get('/api/admin/export-csv', requireAuth, requireRole('ADMIN'), (req: AuthedRequest, res) => {
  const type = typeof req.query['type'] === 'string' ? req.query['type'] : 'logs';
  const db = loadDb();
  let csv = '';
  let filename = 'sentinelx-export.csv';

  if (type === 'cases') {
    filename = 'sentinelx-crime-cases.csv';
    csv = buildCsvDocument(
      ['Case ID', 'Type', 'Category', 'Title', 'Police Station', 'Status', 'Assigned Officer', 'Incident Date', 'Created At'],
      db.cases.map((c) => [
        c.id,
        c.type,
        c.category,
        c.title,
        c.policeStationName,
        c.status,
        c.assignedOfficerName,
        c.incidentDate,
        c.createdAt,
      ]),
    );
  } else if (type === 'complaints') {
    filename = 'sentinelx-dncrp-complaints.csv';
    csv = buildCsvDocument(
      ['Complaint ID', 'District', 'Shop', 'Product', 'Registered MRP', 'Selling Price', 'Overcharge BDT', 'Status', 'Reward Status', 'Fine BDT'],
      db.complaints.map((c) => [
        c.id,
        c.districtName,
        c.shopName,
        c.productName,
        c.registeredMrp,
        c.sellingPrice,
        c.overchargeAmount,
        c.status,
        c.rewardStatus,
        c.fineAmountBdt ?? 0,
      ]),
    );
  } else {
    filename = 'sentinelx-audit-logs.csv';
    csv = buildCsvDocument(
      ['Log ID', 'Timestamp', 'Actor', 'Role', 'Action', 'Target Type', 'Target ID', 'Details'],
      db.auditLogs.map((l) => [
        l.id,
        l.timestamp,
        l.actorName,
        l.actorRole,
        l.action,
        l.targetType,
        l.targetId,
        l.details,
      ]),
    );
  }

  appendAuditLog({
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'ADMIN',
    action: 'CSV_EXPORTED',
    targetType: 'JURISDICTION',
    targetId: type.toUpperCase(),
    details: `Exported ${filename}.`,
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
});

// --- GEMINI AI ROUTES ---

app.post('/api/ai/crime-intelligence', requireAuth, requireRole('ADMIN', 'POLICE'), async (req: AuthedRequest, res) => {
  const { districtId, thanaId, weather, dayOfWeek, date, timeSlot } = req.body ?? {};
  const db = loadDb();
  const thana = db.thanas.find((t) => t.id === thanaId) ?? db.thanas[0];
  const district = db.districts.find((d) => d.id === (districtId || thana.districtId)) ?? db.districts[0];

  try {
    const result = await generateCrimeIntelligenceReport({
      district,
      thana,
      weather: typeof weather === 'string' && weather ? weather : 'Clear Night',
      dayOfWeek: typeof dayOfWeek === 'string' && dayOfWeek ? dayOfWeek : 'Friday',
      date: typeof date === 'string' && date ? date : new Date().toISOString().slice(0, 10),
      timeSlot: typeof timeSlot === 'string' && timeSlot ? timeSlot : '20:00 - 23:59 (Late Evening)',
      cases: db.cases,
    });

    const report = {
      id: `intel-${crypto.randomBytes(4).toString('hex')}`,
      ...result,
      generatedAt: new Date().toISOString(),
    };

    db.intelReports.unshift(report);
    if (db.intelReports.length > 30) {
      db.intelReports = db.intelReports.slice(0, 30);
    }
    saveDb();

    appendAuditLog({
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      action: 'AI_CRIME_INTEL_GENERATED',
      targetType: 'AI',
      targetId: report.id,
      details: `${thana.name}: ${report.riskLevel} risk (${report.probabilityScore}%).`,
    });

    res.json({ report });
  } catch (err) {
    console.error('AI Crime Intelligence error:', err);
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Failed to generate AI Crime Intelligence report via Gemini API.',
    });
  }
});

app.post('/api/ai/sentinel-prime', requireAuth, async (req: AuthedRequest, res) => {
  const { message, history } = req.body ?? {};
  if (typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'Message text is required.' });
    return;
  }

  const user = req.authUser!;
  const db = loadDb();
  const visibleCases =
    user.role === 'CITIZEN'
      ? db.cases.filter((c) => c.citizenId === user.id)
      : db.cases;
  const visibleComplaints =
    user.role === 'CITIZEN'
      ? db.complaints.filter((c) => c.citizenId === user.id)
      : db.complaints;
  const visibleSos =
    user.role === 'CITIZEN'
      ? db.sosAlerts.filter((s) => s.citizenId === user.id)
      : db.sosAlerts;

  try {
    const result = await runSentinelPrimeAssistant({
      message: message.trim().slice(0, 1200),
      history: Array.isArray(history) ? history.slice(-8) : [],
      cases: visibleCases,
      complaints: visibleComplaints,
      sosAlerts: visibleSos,
      districts: db.districts,
      thanas: db.thanas,
    });
    res.json(result);
  } catch (err) {
    console.error('Sentinel Prime error:', err);
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Sentinel Prime could not reach Gemini API. Please check Settings > Secrets.',
    });
  }
});

// --- VITE DEV MIDDLEWARE & PRODUCTION SERVING ---

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Zenclods server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
