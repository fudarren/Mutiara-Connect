"use client";

import { useSyncExternalStore } from "react";
import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import type { StaffSession } from "@/types";
import { createClient } from "@/lib/supabase/client";

type PublicUser = { username: string; name: string; role: "public" };
type AdminUser = { username: string; name: string; role: "admin"; staff: StaffSession };
export type SessionUser = PublicUser | AdminUser;
type SessionSnapshot = { user: SessionUser | null; error: string | null; loading: boolean };
type SessionResult = { ok: true } | { ok: false; error: string };

export const SIGN_IN_REQUIRED_PATHS = ["/feedback", "/notification-preferences"];

const serverSnapshot: SessionSnapshot = { user: null, error: null, loading: true };
let snapshot = serverSnapshot;
const supabase = createClient();

function textMetadata(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

type UserProfile = {
  name: string;
  userCategory: "public" | "staff";
};

type StaffProfile = {
  staffId: string;
  staffRole: string;
  department: string | null;
  assignedZoneId: string | null;
};

async function mapSupabaseUser(user: User | null): Promise<SessionUser | null> {
  if (!user) return null;
  const email = user.email ?? "user";
  const metadata = user.user_metadata ?? {};
  const metadataName = textMetadata(metadata.full_name ?? metadata.name, email);
  const username = textMetadata(metadata.username, email);

  const { data: profile } = await supabase
    .from("User")
    .select("name, userCategory")
    .eq("userId", user.id)
    .maybeSingle() as { data: UserProfile | null };
  const name = profile?.name ?? metadataName;
  if (profile?.userCategory !== "staff") return { username, name, role: "public" };

  const { data: staff } = await supabase
    .from("AuthorizedStaff")
    .select("staffId, staffRole, department, assignedZoneId")
    .eq("userId", user.id)
    .maybeSingle() as { data: StaffProfile | null };
  const staffRole = staff?.staffRole === "Authority officer" || staff?.staffRole === "Project officer"
    ? staff.staffRole
    : "Administrator";

  return {
    username,
    name,
    role: "admin",
    staff: {
      staffId: staff?.staffId ?? user.id,
      name,
      staffRole,
      department: staff?.department ?? "Mutiara Connect",
      assignedZone: staff?.assignedZoneId ?? "All zones",
    },
  };
}

function setSnapshot(next: SessionSnapshot) {
  snapshot = next;
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mutiara-user-session-change"));
}

function isMissingSessionError(error: Error | null) {
  return error?.name === "AuthSessionMissingError" || error?.message === "Auth session missing!";
}

async function updateUserSnapshot(user: User | null) {
  setSnapshot({ user: snapshot.user, error: null, loading: true });
  setSnapshot({ user: await mapSupabaseUser(user), error: null, loading: false });
}

function subscribe(onChange: () => void) {
  let active = true;
  const { data } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
    if (!active) return;
    void updateUserSnapshot(session?.user ?? null).then(() => {
      if (active) onChange();
    });
  });

  void supabase.auth.getUser().then(async (result: { data: { user: User | null }; error: Error | null }) => {
    const { data: authData, error } = result;
    if (!active) return;
    if (!error || isMissingSessionError(error)) await updateUserSnapshot(authData.user);
    else setSnapshot({ user: null, error: "Unable to verify your session. Please sign in again.", loading: false });
    onChange();
  });

  return () => {
    active = false;
    data.subscription.unsubscribe();
  };
}

export function useUserSession() {
  return useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot);
}

export function useHydrated() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export async function signIn(email: string, password: string): Promise<SessionResult> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error || !data.user) return { ok: false, error: error?.message ?? "Unable to sign in." };
  await updateUserSnapshot(data.user);
  return { ok: true };
}

export async function signOut(): Promise<SessionResult> {
  const { error } = await supabase.auth.signOut();
  if (error) return { ok: false, error: error.message };
  setSnapshot({ user: null, error: null, loading: false });
  return { ok: true };
}

export function userHome(user: SessionUser, returnTo?: string | null) {
  if (returnTo && SIGN_IN_REQUIRED_PATHS.includes(returnTo)) return returnTo;
  return user.role === "admin" ? "/admin" : "/";
}
