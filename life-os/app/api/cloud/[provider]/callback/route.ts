import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { finishConnection, isProvider, withResult } from "@/lib/cloud/oauth";

export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const { origin, searchParams } = request.nextUrl;
  if (!isProvider(provider)) return NextResponse.json({ error: "Unknown provider" }, { status: 404 });
  const { user } = await getUser();
  if (!user) return NextResponse.redirect(new URL("/login", origin));

  const { returnTo, result } = await finishConnection(provider, searchParams, { origin, userId: user.id });
  return NextResponse.redirect(withResult(returnTo, origin, result));
}
