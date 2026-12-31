import "server-only";
import { CloudUnavailableError, type CloudProvider } from "./oauth";
import type { CloudItem, CloudPage } from "./types";

// Listados de Google Drive y OneDrive. Se piden al momento y no se guardan en ninguna parte.

export interface ListQuery {
  /** Id de carpeta; vacío = raíz. En Google, "shared" = compartidos conmigo. */
  folder: string;
  search: string;
  page: string;
}

const httpsOnly = (u: string | undefined) => (u?.startsWith("https://") ? u : null);

async function getJson<T>(url: URL, accessToken: string): Promise<T | "unauthorized"> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new CloudUnavailableError("unreachable");
  }
  if (res.status === 401) return "unauthorized";
  if (!res.ok) {
    console.error("[cloud] list error:", url.hostname, res.status);
    throw new CloudUnavailableError(`status ${res.status}`);
  }
  return (await res.json()) as T;
}

const G_FOLDER = "application/vnd.google-apps.folder";
const G_SHORTCUT = "application/vnd.google-apps.shortcut";
const quote = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

interface GoogleFile {
  id: string; name: string; mimeType: string; size?: string; modifiedTime?: string; webViewLink?: string;
  shortcutDetails?: { targetId?: string; targetMimeType?: string };
}

async function listGoogle(accessToken: string, { folder, search, page }: ListQuery): Promise<CloudPage | "unauthorized"> {
  const where = search ? `name contains ${quote(search)}` : folder === "shared" ? "sharedWithMe = true" : `${quote(folder || "root")} in parents`;
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.search = new URLSearchParams({
    q: `${where} and trashed = false`, orderBy: "folder,name_natural", pageSize: "100",
    fields: "nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink,shortcutDetails(targetId,targetMimeType))",
    ...(page && { pageToken: page }),
  }).toString();
  const r = await getJson<{ files?: GoogleFile[]; nextPageToken?: string }>(url, accessToken);
  if (r === "unauthorized") return r;
  const items = (r.files ?? []).map((f): CloudItem => {
    // Un acceso directo a una carpeta se abre como la carpeta.
    const target = f.mimeType === G_SHORTCUT ? f.shortcutDetails : undefined;
    const folderId = f.mimeType === G_FOLDER ? f.id : target?.targetMimeType === G_FOLDER ? target.targetId ?? null : null;
    return { id: f.id, name: f.name, isFolder: folderId !== null, folderId, size: f.size ? Number(f.size) : null, modified: f.modifiedTime ?? null, url: httpsOnly(f.webViewLink) };
  });
  return { items, next: r.nextPageToken ?? null };
}

interface GraphItem {
  id: string; name: string; size?: number; lastModifiedDateTime?: string; webUrl?: string; folder?: object;
  remoteItem?: { folder?: object; webUrl?: string };
}

/** Graph entrega la página siguiente como dirección completa; solo se acepta si es de Graph, porque lleva el token. */
function graphPage(page: string) {
  try {
    const u = new URL(page);
    return u.origin === "https://graph.microsoft.com" && u.pathname.startsWith("/v1.0/") ? u : null;
  } catch {
    return null;
  }
}

async function listMicrosoft(accessToken: string, { folder, search, page }: ListQuery): Promise<CloudPage | "unauthorized"> {
  const base = "https://graph.microsoft.com/v1.0/me/drive";
  let url: URL;
  if (page) {
    const next = graphPage(page);
    if (!next) throw new CloudUnavailableError("invalid page");
    url = next;
  } else {
    url = new URL(search
      ? `${base}/root/search(q='${encodeURIComponent(search.replace(/'/g, "''"))}')`
      : folder ? `${base}/items/${encodeURIComponent(folder)}/children` : `${base}/root/children`);
    url.searchParams.set("$top", "100");
    url.searchParams.set("$select", "id,name,size,lastModifiedDateTime,webUrl,folder,remoteItem");
    if (!search) url.searchParams.set("$orderby", "name");
  }
  const r = await getJson<{ value?: GraphItem[]; "@odata.nextLink"?: string }>(url, accessToken);
  if (r === "unauthorized") return r;
  const items = (r.value ?? []).map((f): CloudItem => ({
    id: f.id, name: f.name, isFolder: !!(f.folder ?? f.remoteItem?.folder),
    // Las carpetas de otra persona (remoteItem) piden un permiso más amplio: se abren en OneDrive.
    folderId: f.folder && !f.remoteItem ? f.id : null,
    size: f.size ?? null, modified: f.lastModifiedDateTime ?? null, url: httpsOnly(f.webUrl ?? f.remoteItem?.webUrl),
  }));
  return { items, next: r["@odata.nextLink"] ?? null };
}

export const listCloudFiles = (provider: CloudProvider, accessToken: string, q: ListQuery) =>
  provider === "google" ? listGoogle(accessToken, q) : listMicrosoft(accessToken, q);
