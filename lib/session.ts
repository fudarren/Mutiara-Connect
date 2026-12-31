"use client";

import { useSyncExternalStore } from "react";
import type { User } from "@supabase/supabase-js";
import type { StaffSession } from "@/types";
import { createClient } from "@/lib/supabase/client";
import { readAccount } from "@/lib/supabase/account";

type PublicUser = { id: string; username: string; name: string; role: "public" };
type AdminUser = { id: string; username: string; name: string; role: "admin"; staff: StaffSession };
export type SessionUser = PublicUser | AdminUser;
type SessionSnapshot = { user: SessionUser | null; error: string | null; loading: boolean };
type SessionResult = { ok: true } | { ok: false; error: string };

export const SIGN_IN_REQUIRED_PATHS = ["/feedback", "/notification-preferences"];

const serverSnapshot: SessionSnapshot = { user: null, error: null, loading: true };
let snapshot = serverSnapshot;
let revision = 0;
const listeners = new Set<() => void>();
let stopAuthSubscription: (() => void) | undefined;
const supabase = createClient();

function textMetadata(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

async function mapSupabaseUser(user: User | null): Promise<SessionUser | null> {
  if (!user) return null;
  const email = user.email ?? "user";
  const account = await readAccount(supabase, user.id);
  return account ? { ...account, id: user.id, username: textMetadata(user.user_metadata?.username, email) } : null;
}

function setSnapshot(next: SessionSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mutiara-user-session-change"));
}

function isMissingSessionError(error: Error | null) {
  return error?.name === "AuthSessionMissingError" || error?.message === "Auth session missing!";
}

async function updateUserSnapshot(user: User | null) {
  const currentRevision = ++revision;
  const account = await mapSupabaseUser(user);
  const error = user && !account ? "Unable to verify your account access." : null;
  if (currentRevision === revision) setSnapshot({ user: account, error, loading: false });
  return error;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (!stopAuthSubscription) {
    let task: ReturnType<typeof setTimeout>;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      clearTimeout(task);
      if (event === "SIGNED_OUT") {
        void updateUserSnapshot(null);
        return;
      }
      task = setTimeout(async () => {
        const beforeVerification = revision;
        const { data: authData, error } = await supabase.auth.getUser();
        if (beforeVerification !== revision) return;
        if (!error || isMissingSessionError(error)) await updateUserSnapshot(authData.user);
        else setSnapshot({ user: null, error: "Unable to verify your session. Please sign in again.", loading: false });
      }, 0);
    });
    stopAuthSubscription = () => {
      clearTimeout(task);
      revision++;
      data.subscription.unsubscribe();
    };
  }

  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) {
      stopAuthSubscription?.();
      stopAuthSubscription = undefined;
    }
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
  return verifyAccount(data.user);
}

export async function registerResident(name: string, email: string, password: string, returnTo: string | null) {
  const redirect = new URL("/login", window.location.origin);
  if (returnTo && SIGN_IN_REQUIRED_PATHS.includes(returnTo)) redirect.searchParams.set("next", returnTo);
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { data: { name: name.trim() }, emailRedirectTo: redirect.href },
  });
  if (error) return { ok: false, error: error.message } as const;
  if (!data.session) return { ok: true, confirmEmail: true } as const;
  return verifyAccount(data.session.user);
}

async function verifyAccount(user: User): Promise<SessionResult> {
  const accountError = await updateUserSnapshot(user);
  if (!accountError) return { ok: true };
  const { error: signOutError } = await supabase.auth.signOut();
  if (signOutError) console.error("Unable to clear the unverified session.", signOutError);
  return { ok: false, error: accountError };
}

export async function signOut(): Promise<SessionResult> {
  try {
    const { removeDevice } = await import("./pushDevice");
    await removeDevice();
  } catch {
    // Browser permissions or storage may already have been revoked.
  }
  const { error } = await supabase.auth.signOut();
  if (error) return { ok: false, error: error.message };
  await updateUserSnapshot(null);
  return { ok: true };
}

export function userHome(user: SessionUser, returnTo?: string | null) {
  if (returnTo && SIGN_IN_REQUIRED_PATHS.includes(returnTo)) return returnTo;
  return user.role === "admin" ? "/admin" : "/";
}
