import { NextResponse, type NextRequest } from "next/server";
import { CloudUnavailableError, getCloudAccess, isProvider } from "@/lib/cloud/oauth";
import { listCloudFiles } from "@/lib/cloud/files";

const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

/** Listado en vivo de una carpeta o búsqueda. Pasa directo al navegador: no se guarda ni se cachea. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!isProvider(provider)) return fail("not_found", 404);
  const q = request.nextUrl.searchParams;
  try {
    const access = await getCloudAccess(provider, provider === "google" ? "drive" : "onedrive");
    if (!access) return fail("not_connected", 401);
    const page = await listCloudFiles(provider, access.accessToken, {
      folder: (q.get("folder") ?? "").slice(0, 300), search: (q.get("q") ?? "").trim().slice(0, 100), page: (q.get("page") ?? "").slice(0, 4000),
    });
    if (page === "unauthorized") return fail("not_connected", 401);
    return NextResponse.json(page, { headers });
  } catch (e) {
    if (e instanceof CloudUnavailableError) return fail("unavailable", 502);
    throw e;
  }
}
