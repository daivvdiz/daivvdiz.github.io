import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { disconnectService, isProvider, isService, safeReturnTo } from "@/lib/cloud/oauth";

export async function POST(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const { origin } = request.nextUrl;
  const form = await request.formData();
  const service = String(form.get("service") ?? "");
  if (!isProvider(provider) || !isService(provider, service)) return NextResponse.json({ error: "Unknown service" }, { status: 404 });
  const { user } = await getUser();
  if (!user) return NextResponse.redirect(new URL("/login", origin), { status: 303 });

  await disconnectService(provider, service, user.id);
  return NextResponse.redirect(new URL(safeReturnTo(String(form.get("returnTo") ?? ""), origin), origin), { status: 303 });
}
