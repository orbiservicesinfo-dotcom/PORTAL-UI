import crypto from 'node:crypto';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import Redis from 'ioredis';
import { createRemoteJWKSet, jwtVerify } from 'jose';

// Docker/production injects secrets as environment variables. Node 22 loads
// the ignored local `.env` only for the developer BFF process.
if (process.env.NODE_ENV !== 'production') process.loadEnvFile?.();

type Profile = { id: string; email: string; name: string; role: string; permissions: string[]; status: 'ACTIVE' };
type Session = { accessToken: string; refreshToken?: string; expiresAt: number; profile: Profile };
type LoginState = { state: string; verifier: string; nonce: string; returnTo: string; expiresAt: number };
const env = (name: string) => { const value = process.env[name]?.trim(); if (!value) throw new Error(`${name} must be configured.`); return value; };
const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 3001);
const origin = (process.env.ORBI_PORTAL_ORIGIN || `http://localhost:${port}`).replace(/\/$/, '');
const core = env('ORBI_CORE_API_BASE_URL').replace(/\/$/, '');
const issuer = env('ORBI_OIDC_ISSUER').replace(/\/$/, '');
// Browser-facing issuer remains public HTTPS. Token exchange, refresh and
// revocation run server-to-server through the private Keycloak network so a
// Cloudflare edge/tunnel interruption cannot break an already signed-in staff
// member when their short-lived access token is renewed.
const oidcBackchannel = (process.env.ORBI_OIDC_BACKCHANNEL_URL || issuer).replace(/\/$/, '');
const clientId = env('ORBI_OIDC_CLIENT_ID');
const clientSecret = env('ORBI_OIDC_CLIENT_SECRET');
const key = Buffer.from(env('ORBI_PORTAL_SESSION_COOKIE_SECRET'), 'base64');
if (key.length !== 32) throw new Error('ORBI_PORTAL_SESSION_COOKIE_SECRET must be a base64-encoded 32-byte secret.');
const ttl = Number(process.env.ORBI_PORTAL_SESSION_TTL_SECONDS || 28_800);
const sessionCookie = production ? '__Host-orbi_portal' : 'orbi_portal';
const stateCookie = production ? '__Host-orbi_oidc' : 'orbi_oidc';
const jwks = createRemoteJWKSet(new URL(`${issuer}/protocol/openid-connect/certs`));
const roles = new Set(['SUPER_ADMIN', 'ADMIN', 'IT', 'AUDIT', 'ACCOUNTANT', 'CUSTOMER_CARE', 'HUMAN_RESOURCE', 'FRAUD', 'RISK_OFFICER', 'MARKETING']);
const b64 = (value: Buffer) => value.toString('base64url');
const random = () => crypto.randomBytes(32).toString('base64url');
const challenge = (value: string) => crypto.createHash('sha256').update(value).digest('base64url');
const returnTo = (value: unknown) => typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/';
const cookies = (request: Request) => Object.fromEntries((request.headers.cookie || '').split(';').map((part) => part.trim().split(/=(.*)/s, 2)).filter(([name]) => name));
const seal = (value: object) => { const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', key, iv); const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]); return `${b64(iv)}.${b64(cipher.getAuthTag())}.${b64(body)}`; };
const unseal = <T,>(value?: string): T | null => { try { if (!value) return null; const [iv, tag, body] = value.split('.').map((part) => Buffer.from(part, 'base64url')); const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv); decipher.setAuthTag(tag); return JSON.parse(Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')) as T; } catch { return null; } };
const setCookie = (response: Response, name: string, value: string, maxAge: number) => response.cookie(name, value, { httpOnly: true, secure: production, sameSite: 'lax', path: '/', maxAge: maxAge * 1000 });
const clearCookie = (response: Response, name: string) => response.clearCookie(name, { httpOnly: true, secure: production, sameSite: 'lax', path: '/' });

class Store {
  private redis?: Redis;
  private memory = new Map<string, { session: Session; expiresAt: number }>();
  constructor() { const url = process.env.ORBI_PORTAL_REDIS_URL; if (url) this.redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false }); if (production && !this.redis) throw new Error('ORBI_PORTAL_REDIS_URL is mandatory in production.'); }
  async put(id: string, session: Session) { if (this.redis) await this.redis.set(`orbi:portal:session:${id}`, JSON.stringify(session), 'EX', ttl); else this.memory.set(id, { session, expiresAt: Date.now() + ttl * 1000 }); }
  async get(id: string) { if (this.redis) { const value = await this.redis.get(`orbi:portal:session:${id}`); return value ? JSON.parse(value) as Session : null; } const value = this.memory.get(id); if (!value || value.expiresAt < Date.now()) { this.memory.delete(id); return null; } return value.session; }
  async remove(id: string) { if (this.redis) await this.redis.del(`orbi:portal:session:${id}`); else this.memory.delete(id); }
}
const store = new Store();
const oidcToken = async (body: URLSearchParams) => { const response = await fetch(`${oidcBackchannel}/protocol/openid-connect/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}` }, body }); const payload = await response.json() as Record<string, any>; if (!response.ok) throw new Error(String(payload.error_description || payload.error || 'Identity token exchange failed.')); return payload; };
const sessionFrom = async (tokens: Record<string, any>, nonce?: string): Promise<Session> => {
  if (!tokens.id_token || !tokens.access_token) throw new Error('Identity provider returned an incomplete token response.');
  const verifiedIdentity = await jwtVerify(String(tokens.id_token), jwks, { issuer, audience: clientId });
  if (nonce && verifiedIdentity.payload.nonce !== nonce) throw new Error('OIDC nonce validation failed.');
  // Keycloak keeps staff realm roles in the access token. Verify its signature
  // and issuer separately, then bind it to this BFF with the authorised party.
  const verifiedAccess = await jwtVerify(String(tokens.access_token), jwks, { issuer });
  if (verifiedAccess.payload.azp !== clientId) throw new Error('Access token was not issued to this portal client.');
  const identityClaims = verifiedIdentity.payload as Record<string, any>;
  const accessClaims = verifiedAccess.payload as Record<string, any>;
  const claims: Record<string, any> = { ...identityClaims, realm_access: accessClaims.realm_access, resource_access: accessClaims.resource_access };
  const candidates = [...(claims.realm_access?.roles || []), ...(claims.resource_access?.[clientId]?.roles || [])].map((role) => String(role).toUpperCase()); const role = candidates.find((candidate) => roles.has(candidate));
  if (!role) throw new Error('This identity does not have an ORBI staff role.');
  return { accessToken: String(tokens.access_token), refreshToken: tokens.refresh_token ? String(tokens.refresh_token) : undefined, expiresAt: Date.now() + Math.max(30, Number(tokens.expires_in || 300)) * 1000, profile: { id: String(claims.sub), email: String(claims.email || ''), name: String(claims.name || claims.preferred_username || 'ORBI Staff'), role, permissions: [], status: 'ACTIVE' } };
};
const refresh = async (session: Session) => session.expiresAt > Date.now() + 45_000 ? session : session.refreshToken ? sessionFrom(await oidcToken(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: session.refreshToken }))) : Promise.reject(new Error('Session expired.'));

const app = express(); app.disable('x-powered-by'); app.set('trust proxy', 1); app.use(express.json({ limit: '256kb' }));
app.use((_request, response, next) => { response.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'" }); next(); });
const csrf = (request: Request, response: Response, next: NextFunction) => { if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next(); const requestOrigin = request.headers.origin; const fetchSite = request.headers['sec-fetch-site']; if ((requestOrigin && requestOrigin !== origin) || (!requestOrigin && fetchSite !== 'same-origin')) return response.status(403).json({ success: false, error: 'CSRF_ORIGIN_REJECTED', message: 'Cross-site staff operation rejected.' }); next(); };
const requireSession = async (request: Request, response: Response, next: NextFunction) => { try { const id = cookies(request)[sessionCookie]; const session = id ? await store.get(id) : null; if (!session) return response.status(401).json({ success: false, error: 'AUTH_REQUIRED', message: 'Sign in to ORBI Control Portal.' }); Object.assign(request, { orbiSession: session, orbiSessionId: id }); next(); } catch { response.status(503).json({ success: false, error: 'SESSION_STORE_UNAVAILABLE', message: 'Secure staff session service is unavailable.' }); } };

app.get('/auth/login', (request, response) => { const state: LoginState = { state: random(), verifier: random(), nonce: random(), returnTo: returnTo(request.query.returnTo), expiresAt: Date.now() + 600_000 }; setCookie(response, stateCookie, seal(state), 600); const url = new URL(`${issuer}/protocol/openid-connect/auth`); url.search = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: `${origin}/auth/callback`, scope: 'openid profile email roles', state: state.state, nonce: state.nonce, code_challenge: challenge(state.verifier), code_challenge_method: 'S256' }).toString(); response.redirect(302, url.toString()); });
app.get('/auth/callback', async (request, response) => { const state = unseal<LoginState>(cookies(request)[stateCookie]); clearCookie(response, stateCookie); try { if (!state || state.expiresAt < Date.now() || state.state !== request.query.state || typeof request.query.code !== 'string') throw new Error('Invalid or expired sign-in response.'); const session = await sessionFrom(await oidcToken(new URLSearchParams({ grant_type: 'authorization_code', code: request.query.code, redirect_uri: `${origin}/auth/callback`, code_verifier: state.verifier })), state.nonce); const id = random(); await store.put(id, session); setCookie(response, sessionCookie, id, ttl); response.redirect(303, state.returnTo); } catch (error) { response.redirect(303, `/?auth_error=${encodeURIComponent(error instanceof Error ? error.message : 'Secure sign-in failed.')}`); } });
app.get('/auth/session', requireSession, async (request, response) => { try { const current = (request as any).orbiSession as Session; const updated = await refresh(current); if (updated !== current) await store.put((request as any).orbiSessionId, updated); response.json({ success: true, data: { user: updated.profile, role: updated.profile.role, permissions: updated.profile.permissions } }); } catch { response.status(401).json({ success: false, error: 'AUTH_EXPIRED', message: 'Your secure staff session has expired.' }); } });
app.post('/auth/logout', csrf, requireSession, async (request, response) => { const session = (request as any).orbiSession as Session; await store.remove((request as any).orbiSessionId); clearCookie(response, sessionCookie); if (session.refreshToken) fetch(`${oidcBackchannel}/protocol/openid-connect/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}` }, body: new URLSearchParams({ token: session.refreshToken, token_type_hint: 'refresh_token' }) }).catch(() => undefined); response.json({ success: true }); });
app.all('/v1/*', csrf, requireSession, async (request, response) => { try { const current = (request as any).orbiSession as Session; const session = await refresh(current); if (session !== current) await store.put((request as any).orbiSessionId, session); const headers = new Headers(); for (const [name, value] of Object.entries(request.headers)) if (typeof value === 'string' && ['content-type', 'idempotency-key', 'x-orbi-device-id', 'x-orbi-fingerprint', 'x-orbi-trace'].includes(name.toLowerCase())) headers.set(name, value); headers.set('authorization', `Bearer ${session.accessToken}`); headers.set('x-orbi-app-id', process.env.ORBI_PORTAL_APP_ID || 'ORBI_NODE_PORTAL_V2026'); headers.set('x-orbi-app-origin', process.env.ORBI_PORTAL_APP_ORIGIN || 'ORBI-NODE-PORTAL-V2026'); headers.set('x-orbi-user-role', session.profile.role); headers.set('x-forwarded-proto', 'https'); const upstream = await fetch(`${core}${request.originalUrl}`, { method: request.method, headers, redirect: 'manual', body: ['GET', 'HEAD'].includes(request.method) ? undefined : JSON.stringify(request.body ?? {}) }); response.status(upstream.status); if (upstream.headers.get('content-type')) response.setHeader('content-type', upstream.headers.get('content-type')!); response.send(Buffer.from(await upstream.arrayBuffer())); } catch (error) { console.error('portal.core_proxy_failed', { method: request.method, path: request.path, error: error instanceof Error ? error.message : 'unknown' }); response.status(502).json({ success: false, error: 'CORE_UNREACHABLE', message: 'ORBI Core could not complete this staff operation.' }); } });
app.get('/health', (_request, response) => response.json({ success: true, service: 'orbi-portal-bff', status: 'healthy' }));
app.get(['/ready', '/health/deep'], (_request, response) => response.json({ success: true, service: 'orbi-portal-bff', status: 'ready' }));
if (production) { const dist = path.resolve(process.cwd(), 'dist'); app.use(express.static(dist, { index: false })); app.get('*', (_request, response) => response.sendFile(path.join(dist, 'index.html'))); }
app.listen(port, () => console.log(`ORBI portal BFF listening on ${port}`));
