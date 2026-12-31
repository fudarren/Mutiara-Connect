import { createClient } from "@/lib/supabase/client";

const ownerKey = "mutiara.pushOwner";
export const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export async function currentDevice() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration?.pushManager.getSubscription();
}

export function ownsDevice(userId: string) {
  return localStorage.getItem(ownerKey) === userId;
}

export async function removeDevice() {
  if (!("serviceWorker" in navigator && "PushManager" in window)) return;
  const subscription = await currentDevice();
  if (subscription) {
    await subscription.unsubscribe();
    await createClient().rpc("set_push_device", { p_endpoint: subscription.endpoint, p_keys: null });
  }
  localStorage.removeItem(ownerKey);
}

export async function enableDevice(userId: string) {
  if (await Notification.requestPermission() !== "granted") {
    throw new Error("Allow notifications in your browser settings, then try again.");
  }
  if (!ownsDevice(userId)) await removeDevice();
  await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  const { error } = await createClient().rpc("set_push_device", {
    p_endpoint: subscription.endpoint, p_keys: subscription.toJSON().keys,
  });
  if (error) {
    await subscription.unsubscribe();
    throw new Error("Could not register this device. Please try again.");
  }
  localStorage.setItem(ownerKey, userId);
}
