import crypto from 'node:crypto';

export type SocialProvider = 'google' | 'facebook' | 'x';

interface PendingStateEntry {
  provider: SocialProvider;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

const globalStore = globalThis as typeof globalThis & {
  __sxOAuthStates?: Map<string, PendingStateEntry>;
};

const pendingStates = (globalStore.__sxOAuthStates ??= new Map());

export const OAUTH_STATE_COOKIE = 'sx_oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'sx_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedOrigin(originHeader: string | undefined, hostHeader?: string): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (hostHeader) {
    if (originHeader === `https://${hostHeader}` || originHeader === `http://${hostHeader}`) {
      return true;
    }
  }
  return originHeader === 'http://localhost:3000' || originHeader === 'http://127.0.0.1:3000';
}

export function getProviderCallbackPath(provider: SocialProvider): string {
  return `/auth/callback/${provider}`;
}

export function getRedirectUri(provider: SocialProvider): string {
  return `${getAppUrl()}${getProviderCallbackPath(provider)}`;
}

export function getOAuthProviderConfig(provider: SocialProvider) {
  if (provider === 'google') {
    const clientId = process.env['GOOGLE_CLIENT_ID']?.trim() || '';
    const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim() || '';
    return {
      configured: Boolean(clientId && clientSecret),
      clientId,
      clientSecret,
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      userInfoUrl: 'https://www.googleapis.com/oauth2/v3/userinfo',
      scope: 'openid email profile',
    };
  }
  if (provider === 'facebook') {
    const clientId = process.env['FACEBOOK_APP_ID']?.trim() || '';
    const clientSecret = process.env['FACEBOOK_APP_SECRET']?.trim() || '';
    return {
      configured: Boolean(clientId && clientSecret),
      clientId,
      clientSecret,
      authorizeUrl: 'https://www.facebook.com/v19.0/dialog/oauth',
      tokenUrl: 'https://graph.facebook.com/v19.0/oauth/access_token',
      userInfoUrl: 'https://graph.facebook.com/me?fields=id,name,email',
      scope: 'email public_profile',
    };
  }
  const clientId = process.env['X_CLIENT_ID']?.trim() || '';
  const clientSecret = process.env['X_CLIENT_SECRET']?.trim() || '';
  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    authorizeUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    userInfoUrl: 'https://api.twitter.com/2/users/me',
    scope: 'tweet.read users.read',
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(provider: SocialProvider): {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');

  pendingStates.set(state, {
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeVerifier, codeChallenge };
}

export function consumeOAuthState(
  provider: SocialProvider,
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { valid: boolean; codeVerifier?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now() || entry.provider !== provider) {
    return { valid: false };
  }
  const expected = Buffer.from(entry.nonceHash, 'utf8');
  const actual = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return { valid: false };
  }
  return { valid: true, codeVerifier: entry.codeVerifier };
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication complete. Returning to Zenclods...'
    : 'Authentication failed. You may close this window and retry.';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Zenclods Authentication</title>
    <style>
      body { background:#000; color:#fff; font-family:system-ui,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; }
      p { border:1px solid #262626; padding:16px 24px; background:#0a0a0a; font-size:14px; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
