"use client";

import { useEffect, useState } from "react";
import { PortalIcon } from "@/components/PortalIcons";
import { createClient } from "@/lib/supabase/client";
import { readNotificationPreferences } from "@/lib/notificationPreferences";
import { useUserSession } from "@/lib/session";

import { TelegramConnectCard } from "@/components/feedback/TelegramConnectCard";
import { PushDevice } from "./PushDevice";

const events = [
  ["urgent", "Urgent closures and alerts"],
  ["published", "New construction"],
  ["schedule", "Schedule changes"],
  ["completed", "Construction completed"],
  ["status", "Complaint status changes"],
  ["resolved", "Complaint resolved"],
  ["announcement", "General announcements"],
] as const;

type Preferences = {
  pushEvents: string[];
  telegramEvents: string[];
  telegramAlerts: boolean;
  telegramEnabled: boolean;
  receiveUrgentAlerts: boolean;
  receiveUpdateNotifications: boolean;
  quietHours: boolean;
  webEnabled: boolean;
};

const initialPreferences: Preferences = {
  telegramAlerts: false,
  pushEvents: ["urgent", "published", "status", "resolved"],
  telegramEvents: ["urgent", "status", "resolved"],
  telegramEnabled: false,
  receiveUrgentAlerts: true,
  receiveUpdateNotifications: true,
  quietHours: true,
  webEnabled: true,
};

function Toggle({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative h-4 w-[31px] shrink-0 cursor-pointer rounded-full transition-colors ${checked ? "bg-[#0c8790]" : "bg-[#dce2e6]"}`}
    >
      <span
        className={`absolute left-0 top-[2px] size-3 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-[15px]" : "translate-x-[2px]"}`}
      />
    </button>
  );
}

export function NotificationPreferences() {
  const { user } = useUserSession();
  return user ? <AccountPreferences key={user.id} userId={user.id} /> : null;
}

function AccountPreferences({ userId }: { userId: string }) {
  const [preferences, setPreferences] = useState(initialPreferences);
  const [showSuccess, setShowSuccess] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const supabase = createClient();

  useEffect(() => {
    let cancelled = false;
    async function loadPreferences() {
      const { data, error: loadError } = await readNotificationPreferences(userId);
      if (cancelled) return;
      if (loadError) {
        setError("Unable to load notification preferences.");
        console.error("Unable to load notification preferences.", loadError);
        return;
      }
      if (data) {
        setPreferences({
          telegramAlerts: data.telegramAlerts,
          pushEvents: data.pushEvents,
          telegramEvents: data.telegramEvents,
          telegramEnabled: data.telegramEnabled,
          receiveUrgentAlerts: data.receiveUrgentAlerts,
          receiveUpdateNotifications: data.receiveUpdateNotifications,
          quietHours: data.quietHours,
          webEnabled: data.webEnabled,
        });
        setSyncedAt(data.updatedAt ?? data.createdAt ?? null);
      }
    }
    void loadPreferences();
    return () => { cancelled = true; };
  }, [userId]);

  useEffect(() => {
    if (!showSuccess) return;
    const timeout = window.setTimeout(() => setShowSuccess(false), 5000);
    const hideWhenLeaving = () => {
      if (document.hidden) setShowSuccess(false);
    };

    document.addEventListener("visibilitychange", hideWhenLeaving);
    window.addEventListener("pagehide", hideWhenLeaving);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", hideWhenLeaving);
      window.removeEventListener("pagehide", hideWhenLeaving);
    };
  }, [showSuccess, syncedAt]);

  const toggle = (key: Exclude<keyof Preferences, "pushEvents" | "telegramEvents">) => {
    setPreferences((current) => ({ ...current, [key]: !current[key] }));
  };

  const reset = () => {
    setPreferences(initialPreferences);
  };
  const savePreferences = async () => {
    setShowSuccess(false);
    setSaving(true);
    setError("");
    const { data: savedPreference, error: saveError } = await supabase
      .from("NotificationPreference")
      .update(preferences)
      .eq("userId", userId)
      .select("updatedAt")
      .single();
    setSaving(false);
    if (saveError) {
      setError("Unable to save notification preferences.");
      console.error("Unable to save notification preferences.", saveError);
      return;
    }
    setSyncedAt(savedPreference.updatedAt);
    setShowSuccess(true);
  };

  const formattedSyncedAt = syncedAt
    ? new Intl.DateTimeFormat("en-MY", {
        timeZone: "Asia/Kuala_Lumpur",
        dateStyle: "medium",
        timeStyle: "medium",
      }).format(new Date(syncedAt))
    : "Not synced yet";

  return (
    <div className="min-h-full bg-[#f5f8fa] px-3 py-4 text-[13px] text-[#10191d] sm:px-[15px] sm:py-5">
      <div className="mx-auto w-full max-w-[1130px]">
        {error && <div role="alert" className="mb-5 rounded border border-[#e6c9c5] bg-[#fff2f0] px-3 py-3 text-[11px] text-[#8e3932]">{error}</div>}
        {showSuccess && (
          <div
            role="status"
            className="mb-5 flex min-h-[43px] items-center gap-2 rounded-[3px] border border-[#e6eaed] bg-white px-2.5 text-[11px] shadow-[0_1px_2px_#dbe3e7]"
          >
            <span className="grid size-[20px] place-items-center">
              <PortalIcon name="accept" size={14} />
            </span>
            <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-2">
              <strong className="text-[12px]">Notification preferences updated successfully</strong>
              <time dateTime={syncedAt ?? undefined} className="text-[11px] text-[#52636a]">
                Last updated {formattedSyncedAt} MYT
              </time>
            </div>
            <button
              type="button"
              onClick={() => setShowSuccess(false)}
              aria-label="Dismiss success message"
              className="ml-auto grid size-[22px] cursor-pointer place-items-center rounded bg-[#eef2f4] hover:bg-[#dfe7ea]"
            >
              <PortalIcon name="close" size={11} />
            </button>
          </div>
        )}

        <div className="mb-6 text-[11px] text-[#64777e]">
          <h1 className="mt-2 text-[30px] font-bold leading-9 tracking-[-0.04em] text-[#10191d]">
            Notification Preferences
          </h1>
          <p className="mt-1 text-[14px] text-[#48606a]">
            Manage alerts and updates for the Mutiara LRT transit network.
          </p>
        </div>

        <fieldset disabled={!syncedAt || saving} className="w-full min-w-0 space-y-4">
          <section className="rounded-md border border-[#e7ecef] bg-white px-4 py-3.5 shadow-[0_1px_2px_#e4eaed]">
            <div className="flex items-start gap-2.5">
              <span className="grid size-[27px] shrink-0 place-items-center rounded-sm bg-[#f1f5f7] text-[#087b84]">
                <PortalIcon name="bell" size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-[16px] font-bold">
                    In-App Notifications
                  </h2>
                  <span className="ml-auto inline-flex h-5 items-center justify-center rounded-full bg-[#b9f3f5] px-2.5 text-[10px] font-bold leading-none text-[#087b84]">
                    Active
                  </span>
                </div>
                <p className="text-[12px] text-[#46616b]">
                  Alerts delivered in the portal
                </p>
              </div>
            </div>
            <div className="mt-7 space-y-5">
              <PreferenceRow
                title="Urgent Alerts"
                description="Safety advisories and immediate disruptions"
              >
                <Toggle
                  checked={preferences.receiveUrgentAlerts}
                  label="Urgent in-app alerts"
                  onChange={() => toggle("receiveUrgentAlerts")}
                />
              </PreferenceRow>
              <PreferenceRow
                title="General Updates"
                description="Construction and announcements. Your own reports always appear in the portal."
              >
                <Toggle
                  checked={preferences.receiveUpdateNotifications}
                  label="General in-app updates"
                  onChange={() => toggle("receiveUpdateNotifications")}
                />
              </PreferenceRow>
            </div>
          </section>

          <section className="rounded-md border border-[#e7ecef] bg-white p-4">
            <h2 className="text-base font-bold">Alerts outside the portal</h2>
            <p className="mt-1 text-xs text-[#46616b]">Choose which updates to receive, then save your preferences. Report submissions are confirmed in the portal only.</p>
            <PushDevice userId={userId} />
            <div className="my-5 space-y-3">
              <PreferenceRow title="Telegram alerts" description="Link your account and turn on alerts to receive messages from the bot.">
                <Toggle checked={preferences.telegramAlerts} label="Telegram alerts" onChange={() => toggle("telegramAlerts")} />
              </PreferenceRow>
              <TelegramConnectCard userId={userId} />
            </div>
            <table className="w-full text-left text-xs">
              <thead><tr className="bg-[#f1f7f8]">
                <th className="p-2">Event</th><th className="w-20 text-center">Web Push</th><th className="w-20 text-center">Telegram</th>
              </tr></thead>
              <tbody>{events.map(([event, label]) => (
                <tr key={event} className="border-b border-[#e7ecef]">
                  <th scope="row" className="px-2 py-3 font-medium">{label}</th>
                  {(["pushEvents", "telegramEvents"] as const).map((channel) => (
                    <td key={channel} className="text-center">
                      <Toggle label={label + (channel === "pushEvents" ? " via Web Push" : " via Telegram")}
                        checked={preferences[channel].includes(event)}
                        onChange={() => setPreferences((current) => ({
                          ...current,
                          [channel]: current[channel].includes(event)
                            ? current[channel].filter((value) => value !== event)
                            : [...current[channel], event],
                        }))} />
                    </td>
                  ))}
                </tr>
              ))}</tbody>
            </table>
          </section>

          <section className="flex items-center gap-2.5 rounded-md border border-[#e7ecef] bg-white px-4 py-3.5 shadow-[0_1px_2px_#e4eaed]">
            <span className="grid size-[28px] shrink-0 place-items-center bg-[#f1f4f6]">
              <PortalIcon name="moon" size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[16px] font-bold">Quiet Hours</h2>
              <p className="text-[12px] text-[#46616b]">
                Hold non-urgent Web Push and Telegram alerts until 7 am MYT. In-app alerts stay live.
              </p>
            </div>
            <span className="hidden bg-[#edf0f2] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#34484f] sm:inline">
              22:00 &ndash; 07:00
            </span>
            <Toggle
              checked={preferences.quietHours}
              label="Quiet hours"
              onChange={() => toggle("quietHours")}
            />
          </section>

          <section className="rounded-md border border-[#e7ecef] bg-white px-4 py-3.5 shadow-[0_1px_2px_#e4eaed]">
            <div className="flex items-start gap-2.5">
              <span className="grid size-[26px] shrink-0 place-items-center">
                <PortalIcon name="round" size={26} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-[16px] font-bold">Telegram Link</h2>
                </div>
                <p className="text-[12px] text-[#46616b]">
                  Show the Telegram reporting link on the report issue page
                </p>
              </div>
            </div>
            <div className="mt-7">
              <PreferenceRow
                title="Enable Telegram link"
                description="Let users connect through Telegram when reporting an issue"
              >
                <Toggle
                  checked={preferences.telegramEnabled}
                  label="Enable Telegram link"
                  onChange={() => toggle("telegramEnabled")}
                />
              </PreferenceRow>
            </div>
          </section>

          <div className="flex flex-col-reverse items-start justify-between gap-3 pt-2 text-[11px] text-[#60747c] sm:flex-row sm:items-center">
            <span>{syncedAt ? `Last updated ${formattedSyncedAt} MYT` : "Not synced yet"}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={reset}
                className="cursor-pointer rounded bg-[#e9eef1] px-3 py-2 text-[12px] font-semibold text-[#34484f] hover:bg-[#dce5e9]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={savePreferences}
                disabled={saving}
                className="flex cursor-pointer items-center gap-1.5 rounded bg-[#006c75] px-4 py-2 text-[12px] font-semibold text-white shadow-sm hover:bg-[#005d65]"
              >
                {saving ? "Saving..." : "Save Preferences"}
              </button>
            </div>
          </div>
        </fieldset>
      </div>
    </div>
  );
}

function PreferenceRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <h3 className="text-[12px] font-bold text-[#142c35]">{title}</h3>
        <p className="text-[11px] text-[#46616b]">{description}</p>
      </div>
      {children}
    </div>
  );
}
