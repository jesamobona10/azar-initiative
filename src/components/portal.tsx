"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import Image from "next/image";
import { getSupabaseClient } from "@/lib/supabase";

type Role = "admin" | "volunteer";
type AttendanceStatus = "registered" | "attended" | "absent";

type Profile = {
  id: string;
  email: string;
  role: Role;
  active: boolean;
};

type Attendee = {
  id: string;
  attendee_number: number | string;
  event_date: string;
  full_name: string;
  age_or_range: string | null;
  gender: string | null;
  phone: string | null;
  house_address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  accessibility_needs: string | null;
  dietary_requirements: string | null;
  attendance_status: AttendanceStatus;
  data_storage_consent: boolean;
  photo_video_consent: boolean;
  interview_audio_consent: boolean;
  created_by: string;
  created_at: string;
};

type StaffMember = Profile & { created_at?: string };
type View = "welcome" | "login" | "invite" | "dashboard";
type Tab = "register" | "participants" | "team";

const EVENT_DATE = "2026-12-19";
const STORAGE_KEY = "azar-demo-attendees-v1";
const DEMO_MODE =
  !process.env.NEXT_PUBLIC_SUPABASE_URL ||
  !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function readDemoRows(): Attendee[] {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function safeText(value: string | null | undefined) {
  return value || "—";
}

function statusClass(status: AttendanceStatus) {
  if (status === "attended") return "status status-attended";
  if (status === "absent") return "status status-absent";
  return "status";
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function Portal() {
  const [view, setView] = useState<View>("welcome");
  const [tab, setTab] = useState<Tab>("register");
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [registeredAttendee, setRegisteredAttendee] = useState<Attendee | null>(null);
  const [editingAttendee, setEditingAttendee] = useState<Attendee | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);
  const [authError, setAuthError] = useState("");
  const [attendeeError, setAttendeeError] = useState("");
  const [busy, setBusy] = useState(false);

  const notify = useCallback((message: string, error = false) => {
    setToast({ message, error });
    window.setTimeout(() => setToast(null), 3600);
  }, []);

  const loadAttendees = useCallback(
    async (supabase: SupabaseClient | null) => {
      if (!supabase) {
        setAttendees(readDemoRows());
        return;
      }
      const { data, error } = await supabase
        .from("event_attendees")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      setAttendees((data || []) as Attendee[]);
    },
    [],
  );

  const loadStaff = useCallback(
    async (supabase: SupabaseClient | null) => {
      if (!profile || profile.role !== "admin") return;
      if (!supabase) {
        setStaff([
          {
            id: "demo-volunteer",
            email: "volunteer@azar.demo",
            role: "volunteer",
            active: true,
          },
        ]);
        return;
      }
      const { data, error } = await supabase
        .from("profiles")
        .select("id,email,role,active,created_at")
        .order("created_at");
      if (error) throw error;
      setStaff((data || []) as StaffMember[]);
    },
    [profile],
  );

  const establishSession = useCallback(
    async (supabase: SupabaseClient, session: Session | null) => {
      if (!session) {
        setProfile(null);
        setView("welcome");
        return;
      }
      const { data, error } = await supabase
        .from("profiles")
        .select("id,email,role,active")
        .eq("id", session.user.id)
        .single();
      if (error) throw error;
      const nextProfile = data as Profile;
      if (!nextProfile.active) {
        await supabase.auth.signOut();
        throw new Error("This account is deactivated. Contact an administrator.");
      }
      setProfile(nextProfile);
      setView("dashboard");
      setTab("register");
      await loadAttendees(supabase);
    },
    [loadAttendees],
  );

  useEffect(() => {
    if (DEMO_MODE) {
      setAttendees(readDemoRows());
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;
    setClient(supabase);
    const isInvite = new URLSearchParams(window.location.hash.slice(1)).get("type") === "invite";
    if (isInvite) setView("invite");

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (isInvite) return;
      void establishSession(supabase, session).catch((error: unknown) => {
        setAuthError(getErrorMessage(error));
        setView("login");
      });
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) throw error;
        if (isInvite) setView("invite");
        else return establishSession(supabase, data.session);
      })
      .catch((error: unknown) => {
        setAuthError(getErrorMessage(error));
        setView("login");
      });

    return () => subscription.unsubscribe();
  }, [establishSession]);

  useEffect(() => {
    if (profile?.role === "admin") {
      void loadStaff(client).catch((error: unknown) =>
        notify(getErrorMessage(error), true),
      );
    }
  }, [client, loadStaff, notify, profile]);

  const visibleAttendees = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return attendees;
    return attendees.filter((row) =>
      [
        row.full_name,
        row.age_or_range,
        row.gender,
        row.phone,
        row.house_address,
        row.attendance_status,
      ].some((value) => String(value || "").toLowerCase().includes(query)),
    );
  }, [attendees, search]);

  const attendedCount = attendees.filter((row) => row.attendance_status === "attended").length;
  const pendingCount = attendees.filter((row) => row.attendance_status === "registered").length;

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setAuthError("");
    const formData = new FormData(event.currentTarget);
    try {
      if (!client) throw new Error("Supabase isn’t configured.");
      const { data, error } = await client.auth.signInWithPassword({
        email: String(formData.get("email")),
        password: String(formData.get("password")),
      });
      if (error) throw error;
      await establishSession(client, data.session);
    } catch (error) {
      setAuthError(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleSetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setAuthError("");
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password"));
    if (password !== String(formData.get("confirmPassword"))) {
      setAuthError("The passwords don’t match.");
      setBusy(false);
      return;
    }
    try {
      if (!client) throw new Error("Supabase isn’t configured.");
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      window.history.replaceState({}, document.title, window.location.pathname);
      const { data, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      await establishSession(client, data.session);
      notify("Your volunteer account is ready.");
    } catch (error) {
      setAuthError(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordReset() {
    const email = (document.querySelector("#email") as HTMLInputElement | null)?.value.trim();
    if (!email) {
      notify("Enter your email address first.", true);
      return;
    }
    if (!client) return;
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
    if (error) notify(error.message, true);
    else notify("If that account exists, a password reset email has been sent.");
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setAttendeeError("");
    const form = event.currentTarget;
    const values = new FormData(form);
    const attendee = {
      event_date: EVENT_DATE,
      full_name: String(values.get("full_name")).trim(),
      age_or_range: String(values.get("age_or_range")).trim() || null,
      gender: String(values.get("gender")) || null,
      phone: String(values.get("phone")).trim() || null,
      house_address: String(values.get("house_address")).trim() || null,
      emergency_contact_name: String(values.get("emergency_contact_name")).trim() || null,
      emergency_contact_phone: String(values.get("emergency_contact_phone")).trim() || null,
      accessibility_needs: String(values.get("accessibility_needs")).trim() || null,
      dietary_requirements: String(values.get("dietary_requirements")).trim() || null,
      attendance_status: String(values.get("attendance_status")) as AttendanceStatus,
      data_storage_consent: values.get("data_storage_consent") === "on",
      photo_video_consent: values.get("photo_video_consent") === "true",
      interview_audio_consent: values.get("interview_audio_consent") === "true",
      created_by: profile?.id,
    };

    try {
      if (!profile) throw new Error("Sign in to register attendees.");
      if (!attendee.data_storage_consent) {
        throw new Error("Data-storage consent is required before saving this record.");
      }
      let saved: Attendee;
      if (DEMO_MODE) {
        const demoRows = readDemoRows();
        const nextNumber =
          demoRows.reduce(
            (max, row) => Math.max(max, Number(row.attendee_number) || 0),
            0,
          ) + 1;
        saved = {
          ...attendee,
          attendee_number: nextNumber,
          created_by: profile.id,
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        };
        const next = [saved, ...demoRows];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        if (!client) throw new Error("Supabase is unavailable.");
        const { data, error } = await client
          .from("event_attendees")
          .insert(attendee)
          .select()
          .single();
        if (error) throw error;
        saved = data as Attendee;
      }
      setAttendees((previous) => [saved, ...previous]);
      setSearch("");
      form.reset();
      setRegisteredAttendee(saved);
      notify("Attendee saved to the participant list.");
    } catch (error) {
      setAttendeeError(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email")).trim().toLowerCase();
    try {
      if (DEMO_MODE) {
        notify("Demo mode: configure Supabase to send real invitations.");
        return;
      }
      const { data } = await client!.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session expired. Please sign in again.");
      const response = await fetch("/api/invite", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not invite volunteer.");
      form.reset();
      notify(`Invitation sent to ${email}.`);
      await loadStaff(client);
    } catch (error) {
      notify(getErrorMessage(error), true);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateAttendee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAttendee || !profile?.active) return;

    setBusy(true);
    const values = new FormData(event.currentTarget);
    const updates = {
      full_name: String(values.get("full_name")).trim(),
      age_or_range: String(values.get("age_or_range")).trim() || null,
      gender: String(values.get("gender")) || null,
      phone: String(values.get("phone")).trim() || null,
      house_address: String(values.get("house_address")).trim() || null,
      emergency_contact_name:
        String(values.get("emergency_contact_name")).trim() || null,
      emergency_contact_phone:
        String(values.get("emergency_contact_phone")).trim() || null,
      accessibility_needs:
        String(values.get("accessibility_needs")).trim() || null,
      dietary_requirements:
        String(values.get("dietary_requirements")).trim() || null,
      attendance_status: String(values.get("attendance_status")) as AttendanceStatus,
      photo_video_consent: values.get("photo_video_consent") === "true",
      interview_audio_consent: values.get("interview_audio_consent") === "true",
    };

    try {
      let updated: Attendee;
      if (DEMO_MODE) {
        updated = { ...editingAttendee, ...updates };
        const next = readDemoRows().map((row) =>
          row.id === updated.id ? updated : row,
        );
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        if (!client) throw new Error("Supabase is unavailable.");
        const { data, error } = await client
          .from("event_attendees")
          .update(updates)
          .eq("id", editingAttendee.id)
          .select()
          .single();
        if (error) throw error;
        updated = data as Attendee;
      }
      setAttendees((previous) =>
        previous.map((row) => (row.id === updated.id ? updated : row)),
      );
      setEditingAttendee(null);
      notify("Attendee details updated.");
    } catch (error) {
      notify(getErrorMessage(error), true);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAttendee(attendee: Attendee) {
    if (!profile?.active) return;
    const tag = `AZAR${String(attendee.attendee_number).padStart(3, "0")}`;
    if (
      !window.confirm(
        `Delete ${attendee.full_name} (${tag})? This permanently removes the attendee record.`,
      )
    ) {
      return;
    }

    setBusy(true);
    try {
      if (DEMO_MODE) {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(readDemoRows().filter((row) => row.id !== attendee.id)),
        );
      } else {
        if (!client) throw new Error("Supabase is unavailable.");
        const { error } = await client
          .from("event_attendees")
          .delete()
          .eq("id", attendee.id);
        if (error) throw error;
      }
      setAttendees((previous) =>
        previous.filter((row) => row.id !== attendee.id),
      );
      notify(`${tag} attendee record deleted.`);
    } catch (error) {
      notify(getErrorMessage(error), true);
    } finally {
      setBusy(false);
    }
  }

  async function toggleStaff(member: StaffMember) {
    if (DEMO_MODE) {
      setStaff((previous) =>
        previous.map((row) =>
          row.id === member.id ? { ...row, active: !row.active } : row,
        ),
      );
      return;
    }
    if (!client) return;
    const { error } = await client
      .from("profiles")
      .update({ active: !member.active })
      .eq("id", member.id);
    if (error) {
      notify(error.message, true);
      return;
    }
    await loadStaff(client);
    notify(`Volunteer ${member.active ? "deactivated" : "reactivated"}.`);
  }

  async function signOut() {
    if (client) {
      const { error } = await client.auth.signOut();
      if (error) notify(error.message, true);
    }
    setProfile(null);
    setView("welcome");
    setTab("register");
  }

  function exportPng() {
    const headers = ["Attendee", "Age", "Gender", "House address", "Phone", "Status"];
    const rows = visibleAttendees.map((row) => [
      row.full_name,
      row.age_or_range || "",
      row.gender || "",
      row.house_address || "",
      row.phone || "",
      row.attendance_status,
    ]);
    const widths = [260, 100, 120, 260, 160, 120];
    const margin = 22;
    const lineHeight = 38;
    const titleHeight = 92;
    const canvas = document.createElement("canvas");
    canvas.width = widths.reduce((total, width) => total + width, 0) + margin * 2;
    canvas.height = titleHeight + (rows.length + 1) * lineHeight + margin * 2;
    const context = canvas.getContext("2d");
    if (!context) {
      notify("Could not create the PNG export.", true);
      return;
    }
    context.fillStyle = "#f6f2e9";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#171717";
    context.fillRect(margin, margin, canvas.width - margin * 2, 55);
    context.fillStyle = "#fffefa";
    context.font = "700 25px Arial";
    context.fillText("AZAR INITIATIVE / OUR HANDS, OUR STORIES", margin + 15, margin + 25);
    context.font = "13px Arial";
    context.fillText("PARTICIPANT ATTENDANCE · PEGI COMMUNITY · 19 DEC 2026", margin + 15, margin + 45);

    const tableTop = margin + titleHeight;
    context.fillStyle = "#c5f542";
    context.fillRect(margin, tableTop, canvas.width - margin * 2, lineHeight);
    context.fillStyle = "#171717";
    context.font = "700 12px Arial";
    let x = margin;
    headers.forEach((header, index) => {
      context.fillText(header.toUpperCase(), x + 8, tableTop + 24);
      x += widths[index];
    });
    context.font = "13px Arial";
    rows.forEach((row, rowIndex) => {
      const y = tableTop + lineHeight * (rowIndex + 1);
      context.fillStyle = rowIndex % 2 === 0 ? "#fffefa" : "#ebe7dd";
      context.fillRect(margin, y, canvas.width - margin * 2, lineHeight);
      context.fillStyle = "#171717";
      let colX = margin;
      row.forEach((value, index) => {
        const text = value.length > 27 ? `${value.slice(0, 24)}…` : value;
        context.fillText(text, colX + 8, y + 24);
        colX += widths[index];
      });
    });
    context.strokeStyle = "#171717";
    context.lineWidth = 2;
    context.strokeRect(
      margin,
      tableTop,
      canvas.width - margin * 2,
      lineHeight * (rows.length + 1),
    );
    canvas.toBlob((blob) => {
      if (!blob) {
        notify("Could not create the PNG export.", true);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "azar-participant-attendance.png";
      link.click();
      URL.revokeObjectURL(url);
    });
  }

  function exportPdf() {
    window.print();
  }

  const isAdmin = profile?.role === "admin";
  const canManageAttendees = Boolean(profile?.active);

  return (
    <div className="app-shell">
      <header className="site-header">
        <button className="brand" type="button" onClick={() => setView("welcome")} aria-label="Azar Initiative home">
          <Image className="brand-logo" src="/azar-logo.jpg" alt="" width={570} height={570} priority />
        </button>
        <div className="header-right">
          <span className="event-date">PEGI COMMUNITY <i /> 19 DEC 2026</span>
          {view !== "dashboard" && view !== "invite" && (
            <button className="button button-outline" onClick={() => setView("login")}>
              VOLUNTEER LOGIN <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
      </header>

      {view === "welcome" && (
        <>
          <main>
            <section className="hero">
              <div className="hero-content">
                <span className="eyebrow">A community gathering · PEGI, Abuja</span>
                <h1>Our hands,<br /><span className="blue-word">our</span><br /><span className="orange-word">stories</span></h1>
                <p className="hero-copy">
                  Every pair of hands has lived through seasons of love, labour, sacrifice and hope.
                  We’re bringing generations together to listen, create and celebrate lives that deserve to be honoured.
                </p>
                <div className="hero-actions">
                  <button className="button button-primary" onClick={() => setView("login")}>
                    VOLUNTEER PORTAL <span aria-hidden="true">↗</span>
                  </button>
                  <a className="button button-outline" href="/event-flyer.png" target="_blank" rel="noreferrer">
                    VIEW EVENT FLYER <span aria-hidden="true">↗</span>
                  </a>
                </div>
                <div className="hero-meta">
                  <span><b>↗</b> Saturday, 19 December 2026</span>
                  <span><b>⌖</b> PEGI Community, Kuje Area Council</span>
                </div>
              </div>
              <div className="hero-art" aria-label="Our Hands, Our Stories event poster">
                <Image src="/event-flyer.png" alt="Azar Initiative — Our Hands, Our Stories community event flyer" width={738} height={1020} priority />
                <span className="art-sticker">DIGNITY<br />CONNECTION<br />LEGACY</span>
              </div>
            </section>
            <section className="impact-strip" aria-label="Initiative values">
              <div className="impact-item"><strong>Every wrinkle carries a memory.</strong><span>We make room for stories and wisdom across generations.</span></div>
              <div className="impact-item"><strong>Growing older isn’t being forgotten.</strong><span>Community, care and connection belong to everyone.</span></div>
              <div className="impact-item"><strong>Our hands. Our stories.</strong><span>An intergenerational community wellbeing initiative.</span></div>
            </section>
          </main>
        </>
      )}

      {(view === "login" || view === "invite") && (
        <main className="auth-wrap">
          <button className="auth-back" onClick={() => setView("welcome")}>← BACK TO HOME</button>
          <div className="auth-grid">
            <aside className="auth-aside">
              <span className="eyebrow">Azar Initiative · Team access</span>
              <h1>{view === "invite" ? "You’re on the team." : "Care starts with showing up."}</h1>
              <p>{view === "invite" ? "Set a password for your volunteer account to continue to the registration desk." : "Sign in to register attendees and support the Our Hands, Our Stories gathering."}</p>
              <div className="auth-aside-note">INVITED VOLUNTEERS ONLY <span aria-hidden="true">↗</span></div>
            </aside>
            <div className="auth-form">
              <h2>{view === "invite" ? "Finish setting up" : "Volunteer sign in"}</h2>
              <p className="muted">{view === "invite" ? "Choose a secure password for your account." : "Use the email address that received your invitation."}</p>
              {view === "invite" ? (
                <form className="form-stack" onSubmit={handleSetPassword}>
                  <div className="field"><label htmlFor="new-password">NEW PASSWORD</label><input id="new-password" name="password" type="password" minLength={8} autoComplete="new-password" required /><small>Use at least 8 characters.</small></div>
                  <div className="field"><label htmlFor="confirm-password">CONFIRM PASSWORD</label><input id="confirm-password" name="confirmPassword" type="password" minLength={8} autoComplete="new-password" required /></div>
                  {authError && <p className="form-error" role="alert">{authError}</p>}
                  <button className="button button-primary" disabled={busy} type="submit">{busy ? "PLEASE WAIT…" : "SET PASSWORD & CONTINUE"} <span aria-hidden="true">↗</span></button>
                </form>
              ) : (
                <form className="form-stack" onSubmit={handleSignIn}>
                  <div className="field"><label htmlFor="email">EMAIL ADDRESS</label><input id="email" name="email" type="email" autoComplete="username" required /></div>
                  <div className="field"><label htmlFor="password">PASSWORD</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
                  {authError && <p className="form-error" role="alert">{authError}</p>}
                  <button className="button button-primary" disabled={busy} type="submit">{busy ? "SIGNING IN…" : "SIGN IN"} <span aria-hidden="true">↗</span></button>
                </form>
              )}
              {!DEMO_MODE && view !== "invite" ? (
                <button className="auth-link" type="button" onClick={handlePasswordReset}>Forgot your password?</button>
              ) : null}
            </div>
          </div>
        </main>
      )}

      {view === "dashboard" && profile && (
        <main className="dashboard">
          <div className="dash-top">
            <div className="dash-title"><span className="eyebrow">PEGI Community · 19 December 2026</span><h1>Registration desk</h1><p>Every name is a story. Thank you for being here.</p></div>
            <div className="user-actions">
              <span className="role-pill">{isAdmin ? "Administrator" : "Volunteer"}</span>
              <span className="user-chip"><strong>{profile.email}</strong><span>Azar Initiative team</span></span>
              <button className="button button-outline button-small" onClick={signOut}>SIGN OUT</button>
            </div>
          </div>
          {DEMO_MODE && <div className="demo-banner"><strong>DEMO MODE</strong> — Records are stored only in this browser. Configure Supabase before entering real attendee information.</div>}
          <nav className="dash-tabs" aria-label="Registration sections">
            <button className={`tab-button ${tab === "register" ? "active" : ""}`} onClick={() => setTab("register")}>REGISTER ATTENDEE</button>
            <button className={`tab-button ${tab === "participants" ? "active" : ""}`} onClick={() => setTab("participants")}>PARTICIPANT ATTENDANCE ({attendees.length})</button>
            {isAdmin && <button className={`tab-button ${tab === "team" ? "active" : ""}`} onClick={() => setTab("team")}>VOLUNTEER ACCESS</button>}
          </nav>
          {tab !== "team" && (
            <div className="stats">
              <div className="stat-card"><span>Total participants</span><strong>{attendees.length}</strong></div>
              <div className="stat-card"><span>Checked in</span><strong>{attendedCount}</strong></div>
              <div className="stat-card"><span>Registered / pending</span><strong>{pendingCount}</strong></div>
            </div>
          )}
          {tab === "register" && (
            <div className="dash-columns">
              <section className="panel">
                <div className="panel-heading"><h2>New attendee</h2><span className="role-pill">REQUIRED CONSENT</span></div>
                <div className="panel-body">
                  <form className="attendee-form" onSubmit={handleRegister}>
                    <div className="form-stack">
                      <div className="field"><label htmlFor="full-name">FULL NAME *</label><input id="full-name" name="full_name" autoComplete="name" required /></div>
                      <div className="form-two">
                        <div className="field"><label htmlFor="age-range">AGE OR AGE RANGE</label><input id="age-range" name="age_or_range" placeholder="e.g. 70–79" /></div>
                        <div className="field"><label htmlFor="gender">GENDER</label><select id="gender" name="gender"><option value="">Prefer not to say / not recorded</option><option>Woman</option><option>Man</option><option>Another identity</option></select></div>
                      </div>
                      <div className="field"><label htmlFor="phone">PHONE NUMBER</label><input id="phone" name="phone" type="tel" autoComplete="tel" /></div>
                      <div className="field"><label htmlFor="house-address">HOUSE ADDRESS</label><input id="house-address" name="house_address" autoComplete="street-address" placeholder="House number, street, and nearby landmark" /></div>
                      <div className="field"><label htmlFor="emergency-name">EMERGENCY CONTACT NAME</label><input id="emergency-name" name="emergency_contact_name" /></div>
                      <div className="field"><label htmlFor="emergency-phone">EMERGENCY CONTACT PHONE</label><input id="emergency-phone" name="emergency_contact_phone" type="tel" /></div>
                      <div className="field"><label htmlFor="accessibility">ACCESSIBILITY OR SUPPORT NEEDS</label><textarea id="accessibility" name="accessibility_needs" /></div>
                      <div className="field"><label htmlFor="dietary">DIETARY REQUIREMENTS</label><input id="dietary" name="dietary_requirements" /></div>
                      <div className="field"><label htmlFor="attendance">ATTENDANCE STATUS</label><select id="attendance" name="attendance_status"><option value="registered">Registered</option><option value="attended">Attended / checked in</option><option value="absent">Absent</option></select></div>
                    </div>
                    <div className="consent-section">
                      <h3>Consent choices *</h3>
                      <div className="form-stack">
                        <label className="checkbox-row"><input name="data_storage_consent" type="checkbox" required /><span>I agree that Azar Initiative may store this attendee information for event coordination and initiative follow-up. *</span></label>
                        <div className="field"><span className="field-label">PHOTO / VIDEO CONSENT *</span><div className="radio-options"><label><input type="radio" name="photo_video_consent" value="true" required /> Yes</label><label><input type="radio" name="photo_video_consent" value="false" /> No</label></div></div>
                        <div className="field"><span className="field-label">INTERVIEW / AUDIO RECORDING CONSENT *</span><div className="radio-options"><label><input type="radio" name="interview_audio_consent" value="true" required /> Yes</label><label><input type="radio" name="interview_audio_consent" value="false" /> No</label></div></div>
                        <small>Ask permission before recording. A “no” does not affect participation.</small>
                      </div>
                    </div>
                    {attendeeError && <p className="form-error" role="alert">{attendeeError}</p>}
                    <button className="button button-primary" disabled={busy} type="submit">{busy ? "CREATING…" : "CREATE ATTENDEE"} <span aria-hidden="true">↗</span></button>
                  </form>
                </div>
              </section>
              <AttendancePanel attendees={visibleAttendees} search={search} setSearch={setSearch} exportPdf={exportPdf} exportPng={exportPng} canManageAttendees={canManageAttendees} onViewCard={setRegisteredAttendee} onEdit={setEditingAttendee} onDelete={handleDeleteAttendee} />
            </div>
          )}
          {tab === "participants" && (
            <AttendancePanel attendees={visibleAttendees} search={search} setSearch={setSearch} exportPdf={exportPdf} exportPng={exportPng} canManageAttendees={canManageAttendees} onViewCard={setRegisteredAttendee} onEdit={setEditingAttendee} onDelete={handleDeleteAttendee} />
          )}
          {tab === "team" && isAdmin && (
            <section className="panel team-panel">
              <div className="panel-heading"><h2>Volunteer access</h2><span className="role-pill">ADMIN ONLY</span></div>
              <div className="panel-body">
                <form id="invite-form" className="form-two invite-form" onSubmit={handleInvite}>
                  <div className="field"><label htmlFor="invite-email">INVITE VOLUNTEER BY EMAIL</label><input id="invite-email" name="email" type="email" placeholder="name@example.com" required /></div>
                  <button className="button button-orange" type="submit" disabled={busy}>{busy ? "SENDING…" : "SEND INVITE ↗"}</button>
                </form>
                <p className="muted">Active volunteers can register, edit, and delete attendee records. Managing volunteer accounts remains admin-only.</p>
                <div className="team-list">
                  {staff.length ? staff.map((member) => (
                    <div className={`team-row ${member.active ? "" : "inactive"}`} key={member.id}>
                      <div><strong>{member.email}</strong><span>{member.role} · {member.active ? "Active" : "Deactivated"}</span></div>
                      {member.role === "volunteer" && <button className={`button button-small ${member.active ? "button-danger" : ""}`} onClick={() => void toggleStaff(member)}>{member.active ? "DEACTIVATE" : "REACTIVATE"}</button>}
                    </div>
                  )) : <p className="muted">No volunteer accounts yet. Invite a volunteer above.</p>}
                </div>
              </div>
            </section>
          )}
        </main>
      )}

      <footer className="site-footer">
        <span>AZAR INITIATIVE <span className="footer-divider">/</span> OUR HANDS, OUR STORIES</span>
        <span>BRINGING HOPE, LOVE AND POSITIVE CHANGE TO COMMUNITIES.</span>
      </footer>
      {toast && <div className={`toast ${toast.error ? "error" : ""}`} role="status" aria-live="polite">{toast.message}</div>}
      {registeredAttendee && (
        <RegistrationFlashcard
          attendee={registeredAttendee}
          onClose={() => setRegisteredAttendee(null)}
        />
      )}
      {editingAttendee && canManageAttendees && (
        <AttendeeEditDialog
          attendee={editingAttendee}
          busy={busy}
          onClose={() => setEditingAttendee(null)}
          onSubmit={handleUpdateAttendee}
        />
      )}
    </div>
  );
}

function RegistrationFlashcard({
  attendee,
  onClose,
}: {
  attendee: Attendee;
  onClose: () => void;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const tag = `AZAR${String(attendee.attendee_number).padStart(3, "0")}`;

  return (
    <div
      className="flashcard-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="flashcard-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="flashcard-dialog-title"
      >
        <div className="flashcard-title-row">
          <div>
            <span className="eyebrow">Registration complete</span>
            <h2 id="flashcard-dialog-title">Attendee card</h2>
          </div>
          <button className="flashcard-close" type="button" onClick={onClose} aria-label="Close attendee card">
            ×
          </button>
        </div>
        <article className="flashcard">
          <div className="flashcard-brand">
            <Image src="/azar-logo.jpg" alt="Azar Initiative" width={84} height={84} />
            <span>OUR HANDS<br />OUR STORIES</span>
          </div>
          <span className="flashcard-label">ATTENDEE NUMBER</span>
          <strong className="flashcard-number">{tag}</strong>
          <div className="flashcard-details">
            <div><span>NAME</span><strong>{attendee.full_name}</strong></div>
            <div><span>AGE</span><strong>{attendee.age_or_range || "—"}</strong></div>
            <div><span>PHONE NUMBER</span><strong>{attendee.phone || "—"}</strong></div>
          </div>
          <div className="flashcard-event">PEGI COMMUNITY · 19 DECEMBER 2026</div>
        </article>
        <div className="flashcard-actions">
          <button className="button button-outline" type="button" onClick={onClose}>DONE</button>
          <button className="button button-primary" type="button" onClick={() => window.print()}>
            PRINT CARD
          </button>
        </div>
      </section>
    </div>
  );
}

function AttendancePanel({
  attendees,
  search,
  setSearch,
  exportPdf,
  exportPng,
  canManageAttendees,
  onViewCard,
  onEdit,
  onDelete,
}: {
  attendees: Attendee[];
  search: string;
  setSearch: (value: string) => void;
  exportPdf: () => void;
  exportPng: () => void;
  canManageAttendees: boolean;
  onViewCard: (attendee: Attendee) => void;
  onEdit: (attendee: Attendee) => void;
  onDelete: (attendee: Attendee) => void;
}) {
  return (
    <section className="panel attendance-panel">
      <div className="panel-heading">
        <h2>Participant attendance</h2>
        <div className="list-toolbar">
          <input className="search-input" type="search" placeholder="Search roster..." aria-label="Search participants" value={search} onChange={(event) => setSearch(event.target.value)} />
          <button className="button button-small" onClick={exportPdf}>DOWNLOAD PDF</button>
          <button className="button button-small button-orange" onClick={exportPng}>DOWNLOAD PNG</button>
        </div>
      </div>
      <div className={`table-wrap ${canManageAttendees ? "admin-table-wrap" : ""}`}>
        <table>
          <thead><tr><th>Actions</th><th>Tag</th><th>Attendee</th><th>Age</th><th>Gender</th><th>House address</th><th>Phone</th><th>Status</th></tr></thead>
          <tbody>
            {attendees.length ? attendees.map((row) => (
              <tr key={row.id}>
                <td>
                  <div className="row-actions">
                    <button className="button button-small" type="button" onClick={() => onViewCard(row)}>VIEW CARD</button>
                    {canManageAttendees && <button className="button button-small" type="button" onClick={() => onEdit(row)}>EDIT</button>}
                    {canManageAttendees && <button className="button button-small button-danger" type="button" onClick={() => onDelete(row)}>DELETE</button>}
                  </div>
                </td>
                <td><strong>AZAR{String(row.attendee_number).padStart(3, "0")}</strong></td>
                <td><strong>{row.full_name}</strong></td>
                <td>{safeText(row.age_or_range)}</td>
                <td>{safeText(row.gender)}</td>
                <td>{safeText(row.house_address)}</td>
                <td>{safeText(row.phone)}</td>
                <td><span className={statusClass(row.attendance_status)}>{row.attendance_status}</span></td>
              </tr>
            )) : <tr><td className="empty-state" colSpan={8}>{search ? "No participants match your search." : "No attendees registered yet. Add the first participant using the form."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AttendeeEditDialog({
  attendee,
  busy,
  onClose,
  onSubmit,
}: {
  attendee: Attendee;
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  return (
    <div
      className="flashcard-overlay edit-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-attendee-title"
      >
        <div className="panel-heading">
          <div>
            <span className="role-pill">ADMIN EDIT</span>
            <h2 id="edit-attendee-title">Edit attendee</h2>
            <p className="muted">
              AZAR{String(attendee.attendee_number).padStart(3, "0")} · storage consent remains recorded.
            </p>
          </div>
          <button className="flashcard-close" type="button" onClick={onClose} disabled={busy} aria-label="Close edit form">×</button>
        </div>
        <form className="edit-form" onSubmit={onSubmit}>
          <div className="form-two">
            <div className="field"><label htmlFor="edit-full-name">FULL NAME *</label><input id="edit-full-name" name="full_name" defaultValue={attendee.full_name} required /></div>
            <div className="field"><label htmlFor="edit-age">AGE OR AGE RANGE</label><input id="edit-age" name="age_or_range" defaultValue={attendee.age_or_range || ""} /></div>
            <div className="field"><label htmlFor="edit-gender">GENDER</label><select id="edit-gender" name="gender" defaultValue={attendee.gender || ""}><option value="">Prefer not to say / not recorded</option><option>Woman</option><option>Man</option><option>Another identity</option></select></div>
            <div className="field"><label htmlFor="edit-phone">PHONE NUMBER</label><input id="edit-phone" name="phone" type="tel" defaultValue={attendee.phone || ""} /></div>
            <div className="field"><label htmlFor="edit-address">HOUSE ADDRESS</label><input id="edit-address" name="house_address" defaultValue={attendee.house_address || ""} /></div>
            <div className="field"><label htmlFor="edit-attendance">ATTENDANCE STATUS</label><select id="edit-attendance" name="attendance_status" defaultValue={attendee.attendance_status}><option value="registered">Registered</option><option value="attended">Attended / checked in</option><option value="absent">Absent</option></select></div>
            <div className="field"><label htmlFor="edit-emergency-name">EMERGENCY CONTACT NAME</label><input id="edit-emergency-name" name="emergency_contact_name" defaultValue={attendee.emergency_contact_name || ""} /></div>
            <div className="field"><label htmlFor="edit-emergency-phone">EMERGENCY CONTACT PHONE</label><input id="edit-emergency-phone" name="emergency_contact_phone" type="tel" defaultValue={attendee.emergency_contact_phone || ""} /></div>
            <div className="field"><label htmlFor="edit-dietary">DIETARY REQUIREMENTS</label><input id="edit-dietary" name="dietary_requirements" defaultValue={attendee.dietary_requirements || ""} /></div>
            <div className="field"><label htmlFor="edit-support">ACCESSIBILITY OR SUPPORT NEEDS</label><textarea id="edit-support" name="accessibility_needs" defaultValue={attendee.accessibility_needs || ""} /></div>
            <div className="field"><span className="field-label">PHOTO / VIDEO CONSENT</span><select name="photo_video_consent" defaultValue={String(attendee.photo_video_consent)}><option value="true">Yes</option><option value="false">No</option></select></div>
            <div className="field"><span className="field-label">INTERVIEW / AUDIO CONSENT</span><select name="interview_audio_consent" defaultValue={String(attendee.interview_audio_consent)}><option value="true">Yes</option><option value="false">No</option></select></div>
          </div>
          <div className="edit-actions">
            <button className="button button-outline" type="button" disabled={busy} onClick={onClose}>CANCEL</button>
            <button className="button button-primary" type="submit" disabled={busy}>{busy ? "SAVING…" : "SAVE CHANGES"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
