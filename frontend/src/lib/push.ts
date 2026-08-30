import { apiGet, apiPost } from "@/lib/api";

export type PushEnableResult =
  | { ok: true }
  | { ok: false; reason: "unsupported" | "denied" | "dismissed" | "error" };

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

// Notification.requestPermission hem Promise hem eski callback imzasını destekler;
// bazı tarayıcılar (özellikle eski Safari) sadece callback sürümünü destekler.
function requestNotificationPermission(): Promise<NotificationPermission> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (perm: NotificationPermission) => {
      if (!settled) {
        settled = true;
        resolve(perm);
      }
    };
    try {
      const maybePromise = Notification.requestPermission(done);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(done);
      }
    } catch {
      done(Notification.permission);
    }
  });
}

export const isPushSupported = (): boolean =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

/** Kullanıcı tarayıcı ayarlarından bildirimi kalıcı olarak engellemiş mi?
 * Bu durumda JS bir daha izin penceresi açtıramaz — kullanıcı elle açmalı. */
export const isPushBlocked = (): boolean => isPushSupported() && Notification.permission === "denied";

export async function isPushEnabled(): Promise<boolean> {
  if (!isPushSupported()) return false;
  if (Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription();
  return Boolean(sub);
}

export async function enablePush(): Promise<PushEnableResult> {
  if (!isPushSupported()) return { ok: false, reason: "unsupported" };

  // Tarayıcı zaten kalıcı olarak reddetmişse yeniden sormanın anlamı yok —
  // requestPermission sessizce "denied" döner, kullanıcıya hiçbir pencere açılmaz.
  if (Notification.permission === "denied") {
    return { ok: false, reason: "denied" };
  }

  const permission = await requestNotificationPermission();
  if (permission === "denied") return { ok: false, reason: "denied" };
  if (permission !== "granted") return { ok: false, reason: "dismissed" };

  try {
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;

    const { public_key } = await apiGet<{ public_key: string }>("/push/vapid-public-key");
    const existing = await reg.pushManager.getSubscription();
    const sub =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(public_key) as BufferSource,
      }));

    await apiPost("/push/subscribe", { subscription: sub.toJSON() });
    return { ok: true };
  } catch (err) {
    console.error("Push aboneliği kurulamadı:", err);
    return { ok: false, reason: "error" };
  }
}

export async function disablePush(): Promise<void> {
  if (!isPushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    await apiPost("/push/unsubscribe", { subscription: sub.toJSON() });
    await sub.unsubscribe();
  }
}
