"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { registerResident, signIn, useHydrated, useUserSession, userHome } from "@/lib/session";
import "@/styles/login.css";

export function LoginPage({ register = false }: { register?: boolean }) {
  const router = useRouter();
  const returnTo = useSearchParams().get("next");
  const hydrated = useHydrated();
  const { user, error: sessionError, loading } = useUserSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmationEmail, setConfirmationEmail] = useState("");
  const prefix = register ? "register" : "login";
  const next = returnTo ? `?next=${encodeURIComponent(returnTo)}` : "";
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (hydrated && user) router.replace(userHome(user, returnTo));
  }, [hydrated, user, router, returnTo]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("fullName") ?? "").trim();
    if (register && !name) return setError("Enter your full name.");
    if (register && fields.get("confirmPassword") !== password) {
      return setError("Passwords do not match.");
    }
    setError("");
    setSubmitting(true);
    try {
      const result = register
        ? await registerResident(name, email, password, returnTo)
        : await signIn(email, password);
      if (!result.ok) setError(result.error);
      else if ("confirmEmail" in result) {
        setConfirmationEmail(email.trim());
        setPassword("");
      }
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-panel">
        <div className="login-brand">
          <Image src="/Mutiara-Connect-Logo.png" alt="" width={54} height={54} loading="eager" />
          Mutiara Connect
        </div>
        <div className="login-content">
          <div className="login-hero">
            <p>Welcome to<br /><span>Mutiara Connect</span></p>
            <Image src="/penang-lrt.png" alt="An LRT train passing George Town shophouses and Penang Bridge" width={1536} height={1024} sizes="(max-width: 759px) 300px, (max-width: 1250px) 48vw, 580px" loading="eager" />
          </div>
          {confirmationEmail ? (
            <div className="login-account" role="status">
              <h1>Check your email</h1>
              <p className="my-5 text-sm leading-6 text-[#52617c]">
                Check <strong className="break-all">{confirmationEmail}</strong> for a confirmation link.
                Open it to finish registration. If you already have an account, sign in below.
              </p>
              <Link href={`/login${next}`} className="login-submit" onNavigate={() => {
                setConfirmationEmail("");
                setEmail("");
              }}>Back to sign in</Link>
            </div>
          ) : (
            <div className="login-account">
              <h1>{register ? "Create account" : "Sign in"}</h1>
              <p className="mt-2 text-sm text-[#52617c]">{register ? "Register as a resident to send reports and manage alerts." : "Enter your account details to continue."}</p>
              <form onSubmit={submit} noValidate={!register} className={register ? "mt-5 grid gap-4" : "mt-7 grid gap-5"}>
                {(error || sessionError) && <p id={`${prefix}-error`} role="alert" className="rounded border border-[#e6c9c5] bg-[#fff2f0] px-3 py-3 text-sm text-[#8e3932]">{error || sessionError}</p>}
                {register && (
                  <label className="grid gap-2 text-sm font-semibold">
                    Full name
                    <input name="fullName" autoComplete="name" required maxLength={120} className="login-input" onChange={() => setError("")} />
                  </label>
                )}
                <label className="grid gap-2 text-sm font-semibold" htmlFor={`${prefix}-email`}>
                  Email
                  <input id={`${prefix}-email`} type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} autoComplete="email" autoCapitalize="none" spellCheck={false} required aria-describedby={error || sessionError ? `${prefix}-error` : undefined} className="login-input" />
                </label>
                <label className="grid gap-2 text-sm font-semibold" htmlFor={`${prefix}-password`}>
                  Password
                  <input id={`${prefix}-password`} type="password" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} autoComplete={register ? "new-password" : "current-password"} minLength={register ? 8 : undefined} required aria-describedby={error || sessionError ? `${prefix}-error` : undefined} className="login-input" />
                  {register && <span className="text-xs font-normal text-[#52617c]">Use at least 8 characters.</span>}
                </label>
                {register && (
                  <label className="grid gap-2 text-sm font-semibold">
                    Confirm password
                    <input type="password" name="confirmPassword" autoComplete="new-password" required className="login-input" onChange={() => setError("")} />
                  </label>
                )}
                <button type="submit" disabled={!hydrated || loading || submitting || Boolean(user)} className="login-submit">
                  {register ? (submitting ? "Creating account..." : "Create account") : (submitting ? "Signing in..." : "Sign in")}
                </button>
              </form>
              {!register && <Link href="/" className="login-guest">Continue as guest</Link>}
              <p className="mt-5 text-center text-sm text-[#52617c]">
                {register ? "Already have an account?" : "New to Mutiara Connect?"}{" "}
                <Link className="font-semibold text-[#2248be] hover:underline" href={`${register ? "/login" : "/register"}${next}`}>
                  {register ? "Sign in" : "Create account"}
                </Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
