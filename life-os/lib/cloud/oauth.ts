import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getUser } from "@/lib/supabase/server";

// Conexión con nubes externas (Google y Microsoft).
// Nada llega a Supabase: el permiso vive en cookies httpOnly cifradas de este navegador,
// atadas al usuario de LIFE OS, así que cada dispositivo se conecta por separado.

export type CloudProvider = "google" | "microsoft";
export type GoogleService = "drive" | "calendar" | "gmail";
export type CloudService = GoogleService | "onedrive";
export type CloudResult = "connected" | "denied" | "error" | "not_configured";

const G = "https://www.googleapis.com/auth/";

interface ProviderConfig {
  authUrl: string;
  tokenUrl: string;
  env: [id: string, secret: string];
  /** Permisos que se piden siempre, además de los del servicio. */
  baseScopes: string[];
  authParams: Record<string, string>;
  /** Permisos aceptados por servicio: el primero es el que se pide; basta con tener uno. */
  services: Partial<Record<CloudService, string[]>>;
  /** Permisos que se suman con ?write=1. */
  write: Partial<Record<CloudService, string>>;
}

const PROVIDERS: Record<CloudProvider, ProviderConfig> = {
  google: {
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    env: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    baseScopes: [],
    // consent: Google solo entrega refresh token cuando se muestra el consentimiento.
    // select_account: cada persona elige qué cuenta enlazar.
    authParams: { access_type: "offline", include_granted_scopes: "true", prompt: "consent select_account" },
    services: {
      // Solo nombres, carpetas y enlaces: LIFE OS no puede leer el contenido de los archivos.
      drive: [`${G}drive.metadata.readonly`],
      calendar: [`${G}calendar.readonly`, `${G}calendar.events`],
      gmail: [`${G}gmail.readonly`],
    },
    write: { calendar: `${G}calendar.events` },
  },
  microsoft: {
    // "common": cuentas personales (Outlook, Hotmail, Live) y de trabajo o estudio.
    authUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    env: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"],
    baseScopes: ["offline_access"],
    authParams: { response_mode: "query", prompt: "select_account" },
    services: { onedrive: ["Files.Read"] },
    write: {},
  },
};

/** El proveedor no respondió bien; la conexión puede seguir siendo válida. */
export class CloudUnavailableError extends Error {}

export const isProvider = (p: string): p is CloudProvider => p === "google" || p === "microsoft";
export const isService = (provider: CloudProvider, s: string): s is CloudService => Object.hasOwn(PROVIDERS[provider].services, s);

function credentials(provider: CloudProvider) {
  const [idName, secretName] = PROVIDERS[provider].env;
  const id = process.env[idName], secret = process.env[secretName];
  const cookieSecret = process.env.CLOUD_COOKIE_SECRET;
  return id && secret && cookieSecret && cookieSecret.length >= 32 ? { id, secret } : null;
}
export const isConfigured = (provider: CloudProvider) => credentials(provider) !== null;

// ---- Cifrado -------------------------------------------------------------

const key = () => createHash("sha256").update(process.env.CLOUD_COOKIE_SECRET ?? "").digest();

function seal(value: unknown, context: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(context));
  const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

/** null si la cookie fue alterada, es de otro usuario o cambió el secreto. */
function unseal<T>(sealed: string, context: string): T | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(context)).setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8")) as T;
  } catch {
    return null;
  }
}

// ---- Cookies -------------------------------------------------------------

interface Connection {
  refreshToken: string;
  accessToken?: string;
  /** Milisegundos (epoch) en que vence accessToken. */
  expiresAt?: number;
  scopes: string[];
  services: CloudService[];
}

const CHUNK = 3500; // Un navegador admite unos 4096 bytes por cookie.
const MAX_CHUNKS = 3;
const cookieOptions = (maxAge: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge });
const chunkName = (provider: CloudProvider, i: number) => `lo-cloud-${provider}.${i}`;

async function readConnection(provider: CloudProvider, userId: string) {
  if (!isConfigured(provider)) return null;
  const store = await cookies();
  let sealed = "";
  for (let i = 0; i < MAX_CHUNKS; i++) sealed += store.get(chunkName(provider, i))?.value ?? "";
  return sealed ? unseal<Connection>(sealed, `${provider}:${userId}`) : null;
}

async function writeConnection(provider: CloudProvider, userId: string, c: Connection | null) {
  let sealed = c ? seal(c, `${provider}:${userId}`) : "";
  // Si no cabe, se guarda sin el token corto: se pide uno nuevo en cada consulta.
  if (c && sealed.length > CHUNK * MAX_CHUNKS) sealed = seal({ ...c, accessToken: undefined, expiresAt: undefined }, `${provider}:${userId}`);
  const store = await cookies();
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const part = sealed.slice(i * CHUNK, (i + 1) * CHUNK);
    if (part) store.set(chunkName(provider, i), part, cookieOptions(180 * 24 * 3600));
    else if (store.has(chunkName(provider, i))) store.set(chunkName(provider, i), "", cookieOptions(0));
  }
}

// ---- Tokens --------------------------------------------------------------

interface TokenResponse { access_token: string; expires_in: number; refresh_token?: string; scope?: string }

async function requestToken(provider: CloudProvider, params: Record<string, string>): Promise<TokenResponse | "rejected"> {
  const cred = credentials(provider);
  if (!cred) throw new CloudUnavailableError("not configured");
  let res: Response;
  try {
    res = await fetch(PROVIDERS[provider].tokenUrl, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ client_id: cred.id, client_secret: cred.secret, ...params }),
    });
  } catch {
    throw new CloudUnavailableError("token endpoint unreachable");
  }
  const body = (await res.json().catch(() => null)) as (Partial<TokenResponse> & { error?: string }) | null;
  if (res.ok && body?.access_token) return { ...body, access_token: body.access_token, expires_in: Number(body.expires_in) || 3600 };
  // Solo invalid_grant significa que el permiso ya no sirve; lo demás es configuración o una falla temporal.
  if (body?.error === "invalid_grant") return "rejected";
  console.error(`[cloud] ${provider} token error:`, res.status, body?.error ?? "");
  throw new CloudUnavailableError("token request failed");
}

// Microsoft puede devolver los permisos con el prefijo https://graph.microsoft.com/.
const parseScopes = (s: string | undefined) => (s ?? "").split(/\s+/).filter(Boolean).map((x) => x.replace(/^https:\/\/graph\.microsoft\.com\//, ""));
const hasService = (provider: CloudProvider, service: CloudService, scopes: string[]) => !!PROVIDERS[provider].services[service]?.some((s) => scopes.includes(s));

/**
 * Token vigente para un servicio, renovado si hacía falta, o null si no está conectado en este navegador.
 * Lanza CloudUnavailableError si el proveedor falla. Las renovaciones solo se guardan desde
 * Route Handlers y Server Actions; en un Server Component el token sirve, pero no se conserva.
 */
export async function getCloudAccess(provider: CloudProvider, service: CloudService): Promise<{ accessToken: string; scopes: string[] } | null> {
  const { user } = await getUser();
  if (!user) return null;
  const c = await readConnection(provider, user.id);
  if (!c || !c.services.includes(service)) return null;
  if (c.accessToken && (c.expiresAt ?? 0) > Date.now() + 60_000) return { accessToken: c.accessToken, scopes: c.scopes };

  const t = await requestToken(provider, { grant_type: "refresh_token", refresh_token: c.refreshToken });
  const save = async (next: Connection | null) => {
    try {
      await writeConnection(provider, user.id, next);
    } catch {
      // Llamado desde un Server Component: no se pueden escribir cookies.
    }
  };
  if (t === "rejected") {
    await save(null);
    return null;
  }
  await save({ ...c, refreshToken: t.refresh_token ?? c.refreshToken, accessToken: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 });
  return { accessToken: t.access_token, scopes: c.scopes };
}
export const getGoogleAccess = (service: GoogleService) => getCloudAccess("google", service);

/** Estado para la interfaz, sin llamar al proveedor. */
export async function getCloudServices(provider: CloudProvider) {
  const { user } = await getUser();
  const c = user ? await readConnection(provider, user.id) : null;
  return { configured: isConfigured(provider), services: c?.services ?? [], scopes: c?.scopes ?? [] };
}
export async function getGoogleServices() {
  const s = await getCloudServices("google");
  return { ...s, services: s.services as GoogleService[] };
}

// ---- Conectar y desconectar ----------------------------------------------

interface Pending { state: string; verifier: string; service: CloudService; returnTo: string }
const PENDING_COOKIE = "lo-cloud-pending";
const callbackUrl = (origin: string, provider: CloudProvider) => `${origin}/api/cloud/${provider}/callback`;

/** Solo rutas internas: evita que el regreso termine en otro sitio. */
export function safeReturnTo(path: string | null | undefined, origin: string) {
  try {
    const u = new URL(path || "/", origin);
    if (path?.startsWith("/") && u.origin === origin) return u.pathname + u.search;
  } catch {
    // Ruta inválida
  }
  return "/overview";
}
export function withResult(returnTo: string, origin: string, result: CloudResult) {
  const u = new URL(returnTo, origin);
  u.searchParams.set("cloud", result);
  return u;
}

/** Prepara la conexión y devuelve la dirección de consentimiento, o null si faltan las variables. */
export async function startConnection(provider: CloudProvider, service: CloudService, opts: { origin: string; returnTo: string; write: boolean; userId: string }) {
  const cred = credentials(provider);
  if (!cred) return null;
  const cfg = PROVIDERS[provider];
  const pending: Pending = { state: randomBytes(24).toString("base64url"), verifier: randomBytes(48).toString("base64url"), service, returnTo: opts.returnTo };
  (await cookies()).set(PENDING_COOKIE, seal(pending, `pending:${provider}:${opts.userId}`), cookieOptions(600));
  const scopes = [...cfg.baseScopes, cfg.services[service]![0]];
  if (opts.write && cfg.write[service]) scopes.push(cfg.write[service]);
  const url = new URL(cfg.authUrl);
  url.search = new URLSearchParams({
    ...cfg.authParams, client_id: cred.id, response_type: "code", redirect_uri: callbackUrl(opts.origin, provider),
    scope: scopes.join(" "), state: pending.state,
    code_challenge: createHash("sha256").update(pending.verifier).digest("base64url"), code_challenge_method: "S256",
  }).toString();
  return url;
}

export async function finishConnection(provider: CloudProvider, params: URLSearchParams, opts: { origin: string; userId: string }): Promise<{ returnTo: string; result: CloudResult }> {
  const store = await cookies();
  const sealed = store.get(PENDING_COOKIE)?.value;
  store.set(PENDING_COOKIE, "", cookieOptions(0));
  const pending = sealed ? unseal<Pending>(sealed, `pending:${provider}:${opts.userId}`) : null;
  if (!pending || params.get("state") !== pending.state) return { returnTo: "/overview", result: "error" };
  const done = (result: CloudResult) => ({ returnTo: pending.returnTo, result });
  const code = params.get("code");
  if (!code) return done(params.get("error") === "access_denied" ? "denied" : "error");

  try {
    const t = await requestToken(provider, { grant_type: "authorization_code", code, redirect_uri: callbackUrl(opts.origin, provider), code_verifier: pending.verifier });
    if (t === "rejected" || !t.refresh_token) return done("error");
    const scopes = parseScopes(t.scope);
    // En Google se puede desmarcar un permiso en la pantalla de consentimiento.
    if (!hasService(provider, pending.service, scopes)) return done("denied");
    const before = await readConnection(provider, opts.userId);
    const services = [...new Set([...(before?.services ?? []), pending.service])].filter((s) => hasService(provider, s, scopes));
    await writeConnection(provider, opts.userId, { refreshToken: t.refresh_token, accessToken: t.access_token, expiresAt: Date.now() + t.expires_in * 1000, scopes, services });
    return done("connected");
  } catch (e) {
    if (e instanceof CloudUnavailableError) return done("error");
    throw e;
  }
}

/** Quita un servicio de este navegador. No revoca en el proveedor: eso cortaría los demás servicios y dispositivos. */
export async function disconnectService(provider: CloudProvider, service: CloudService, userId: string) {
  const c = await readConnection(provider, userId);
  const services = c?.services.filter((s) => s !== service) ?? [];
  await writeConnection(provider, userId, c && services.length ? { ...c, services } : null);
}
