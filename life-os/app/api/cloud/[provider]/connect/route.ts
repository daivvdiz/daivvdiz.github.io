import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { isProvider, isService, safeReturnTo, startConnection, withResult } from "@/lib/cloud/oauth";

export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const { origin, searchParams } = request.nextUrl;
  const service = searchParams.get("service") ?? "";
  if (!isProvider(provider) || !isService(provider, service)) return NextResponse.json({ error: "Unknown service" }, { status: 404 });
  const { user } = await getUser();
  if (!user) return NextResponse.redirect(new URL("/login", origin));

  const returnTo = safeReturnTo(searchParams.get("returnTo"), origin);
  const url = await startConnection(provider, service, { origin, returnTo, write: searchParams.get("write") === "1", userId: user.id });
  return NextResponse.redirect(url ?? withResult(returnTo, origin, "not_configured"));
}
