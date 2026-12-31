"use client";

import { useCallback, useEffect, useState } from "react";
import { TELEGRAM_BOT_URL, createTelegramLinkCode, disconnectTelegram, readTelegramLink, type TelegramLink } from "@/lib/supabase/telegram";

const text = "text-[14px] leading-5 text-[#5b6b72]";
const textButton = "inline-flex min-h-8 items-center text-[14px] font-medium text-[#087b84] underline underline-offset-4 disabled:opacity-60";
const mainButton = "inline-flex h-11 items-center justify-center rounded-lg bg-[#087b84] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#066a72] disabled:opacity-60";

export function TelegramConnectCard({ userId, variant = "report" }: { userId: string; variant?: "report" | "preferences" }) {
  const reporting = variant === "report";
  const [link, setLink] = useState<TelegramLink | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    const current = await readTelegramLink(userId);
    if (current) setLink(current);
    else setMessage("Unable to check your Telegram connection. Refresh to try again.");
    return current;
  }, [userId]);

  // Check now, and again whenever the resident returns from Telegram.
  useEffect(() => {
    const check = () => void refresh();
    const first = window.setTimeout(check, 0);
    window.addEventListener("focus", check);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("focus", check);
    };
  }, [refresh]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    await action();
    setBusy(false);
  }

  const generateCode = () => run(async () => {
    const next = await createTelegramLinkCode();
    setCopied(false);
    if (next) setCode(next);
    else setMessage("Unable to create a code. Please try again.");
  });

  const checkConnection = () => run(async () => {
    const current = await refresh();
    if (current && !current.isTelegramLinked) setMessage("Not connected yet. Send the code to the bot, then check again.");
  });

  const disconnect = () => run(async () => {
    if (!(await disconnectTelegram())) return setMessage("Unable to disconnect Telegram. Please try again.");
    setCode("");
    await refresh();
  });

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setMessage("Copy is unavailable. Please type the code in Telegram.");
    }
  }

  return (
    <div className={reporting ? "grid gap-3 rounded-xl border border-[#dde5e8] bg-white p-5 text-[#1b2b33]" : "mt-3 grid gap-2"}>
      {reporting && <h2 className="text-[16px] font-semibold">Report through Telegram</h2>}

      {link?.isTelegramLinked ? (
        <>
          <p role="status" className="flex items-center gap-2 text-[15px] leading-5">
            <span aria-hidden="true" className="block size-2 shrink-0 rounded-full bg-[#24733b]" />
            <span className="min-w-0 break-words">Connected{link.telegramUserName ? ` as @${link.telegramUserName}` : ""}</span>
          </p>
          {reporting && <p className={text}>Reports you send to the bot also appear on this page.</p>}
          <div className="flex gap-5">
            <a href={TELEGRAM_BOT_URL} target="_blank" rel="noreferrer" className={textButton}>Open the bot</a>
            <button type="button" disabled={busy} onClick={disconnect} className={textButton}>Disconnect</button>
          </div>
        </>
      ) : code ? (
        <>
          <p className={text}>Copy this code, open the bot and press Start. Then paste the code and send it.</p>
          <div className="flex items-center justify-between gap-3 rounded-lg bg-[#edf2f3] py-1 pl-4 pr-1">
            <strong className="font-mono text-[18px] font-semibold">{code}</strong>
            <button type="button" onClick={copyCode} className="h-10 rounded-md bg-white px-3 text-[14px] font-medium transition-colors hover:text-[#087b84]">{copied ? "Copied" : "Copy"}</button>
          </div>
          <a href={TELEGRAM_BOT_URL} target="_blank" rel="noreferrer" className={mainButton}>Open Telegram</a>
          <p className={text}>The code works once and lasts 10 minutes.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <button type="button" disabled={busy} onClick={checkConnection} className={textButton}>Check connection</button>
            <button type="button" disabled={busy} onClick={generateCode} className={textButton}>Get a new code</button>
          </div>
        </>
      ) : (
        <>
          <p className={text}>{reporting
            ? "Connect your account to send reports and check their status from Telegram."
            : "Connect your Telegram account to receive alerts and send reports."}</p>
          <button type="button" disabled={busy || !link} onClick={generateCode} className={mainButton}>Connect Telegram</button>
        </>
      )}
      {message && <p className="text-[14px] leading-5 text-[#b3202a]" role="alert">{message}</p>}
    </div>
  );
}
