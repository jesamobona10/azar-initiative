import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function getInviteSiteUrl() {
  if (process.env.VERCEL === "1") {
    const host =
      process.env.VERCEL_ENV === "production"
        ? process.env.VERCEL_PROJECT_PRODUCTION_URL || "azar-initiative.vercel.app"
        : process.env.VERCEL_URL ||
          process.env.VERCEL_PROJECT_PRODUCTION_URL ||
          "azar-initiative.vercel.app";
    return `https://${host}`;
  }

  return process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:4173";
}

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json({ error: "Server is missing Supabase configuration." }, { status: 500 });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: "A valid user session is required." }, { status: 401 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("role,active")
    .eq("id", user.id)
    .single();
  if (profileError || !profile?.active || profile.role !== "admin") {
    return NextResponse.json(
      { error: "Only an active administrator can invite volunteers." },
      { status: 403 },
    );
  }

  let email: string;
  try {
    const body: unknown = await request.json();
    email =
      typeof body === "object" && body !== null && "email" in body && typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";
  } catch {
    return NextResponse.json({ error: "A valid email address is required." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "A valid email address is required." }, { status: 400 });
  }

  let redirectTo: string;
  try {
    const redirect = new URL("/", getInviteSiteUrl());
    redirect.searchParams.set("invite", "1");
    redirectTo = redirect.toString();
  } catch {
    return NextResponse.json({ error: "The invitation redirect URL is invalid." }, { status: 500 });
  }

  const { error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (inviteError) {
    return NextResponse.json({ error: inviteError.message }, { status: 400 });
  }

  return NextResponse.json({ message: "Volunteer invitation sent." });
}
