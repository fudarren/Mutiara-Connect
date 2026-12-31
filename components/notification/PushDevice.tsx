"use client";

import { useEffect, useState } from "react";
import { currentDevice, enableDevice, ownsDevice, publicKey, removeDevice } from "@/lib/pushDevice";

export function PushDevice({ userId }: { userId: string }) {
  const [state, setState] = useState<"on" | "off" | "busy" | "unsupported">("busy");
  const [error, setError] = useState("");
  useEffect(() => {
    async function check() {
      if (!publicKey || !("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
        return setState("unsupported");
      }
      setState(ownsDevice(userId) && await currentDevice() ? "on" : "off");
    }
    void check().catch(() => setState("unsupported"));
  }, [userId]);

  async function change() {
    setState("busy");
    setError("");
    try {
      if (state === "on") await removeDevice();
      else await enableDevice(userId);
      setState(state === "on" ? "off" : "on");
    } catch (cause) {
      setState(state);
      setError(cause instanceof Error ? cause.message : "Unable to change push notifications.");
    }
  }

  return (
    <div className="mt-4 rounded-md bg-[#f1f7f8] p-3">
      <h3 className="font-bold">Web Push on this device</h3>
      {state === "unsupported" ? (
        <p className="mt-1">Push is unavailable here. Use a supported browser over HTTPS. On iPhone, open the app from your Home Screen.</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-[#46616b]">Device changes take effect immediately. Signing out stops alerts on this device.</p>
          <button type="button" onClick={change} disabled={state === "busy"}
            className="mt-3 rounded bg-[#006c75] px-4 py-2 font-semibold text-white disabled:opacity-60">
            {state === "busy" ? "Checking…" : state === "on" ? "Disable Web Push" : "Enable Web Push"}
          </button>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
    </div>
  );
}
