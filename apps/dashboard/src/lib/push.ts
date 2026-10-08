import { Duration, Effect, Option } from "effect";
import { localRuntime } from "$lib/constants";
import { PushRPCClient, ReintersectClientRuntime } from "$lib/effect";
import {
  PUBLIC_VAPID_PUBLIC_KEY_DEV,
  PUBLIC_VAPID_PUBLIC_KEY_PROD,
  PUBLIC_VAPID_PUBLIC_KEY_STAGING,
} from "$env/static/public";

export type PushCapability = "checking" | "supported" | "unsupported";

const SERVICE_WORKER_ACTIVATION_TIMEOUT = Duration.seconds(10);

export class PushNotificationsError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    // i18n-ignore: error class name
    this.name = "PushNotificationsError";
  }
}

const configuredVapidPublicKey = () => {
  const subdomain = import.meta.env.APP_DEPLOYMENT_ENV as string;

  if (localRuntime) return PUBLIC_VAPID_PUBLIC_KEY_DEV;
  if (subdomain === "production") return PUBLIC_VAPID_PUBLIC_KEY_PROD;
  return PUBLIC_VAPID_PUBLIC_KEY_STAGING;
};

export const getVapidPublicKey = () => {
  const key = configuredVapidPublicKey();

  if (!key) throw new PushNotificationsError("The push notification public key is unavailable");
  return key;
};

export const urlBase64ToUint8Array = (base64String: string) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");

  return Uint8Array.from(window.atob(base64), (character) => character.charCodeAt(0));
};

export const getApplicationServerKey = () => urlBase64ToUint8Array(getVapidPublicKey());

export const isPushSupported = () =>
  typeof window !== "undefined" &&
  "Notification" in window &&
  "serviceWorker" in navigator &&
  "PushManager" in window;

const serviceWorkerNotReady = () =>
  new PushNotificationsError("The service worker is not ready; reload and try again");

const getServiceWorkerRegistration = async () => {
  if (!isPushSupported()) {
    throw new PushNotificationsError("Push notifications are not supported on this device");
  }

  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) throw serviceWorkerNotReady();

  return registration;
};

const getActivePushManager = async (registration: ServiceWorkerRegistration) => {
  if (registration.active) return registration.pushManager;

  const readyRegistration = await Effect.promise(() => navigator.serviceWorker.ready).pipe(
    Effect.timeoutOption(SERVICE_WORKER_ACTIVATION_TIMEOUT),
    Effect.runPromise,
  );

  return Option.getOrThrowWith(readyRegistration, serviceWorkerNotReady).pushManager;
};

export const getBrowserPushState = async () => {
  const { pushManager } = await getServiceWorkerRegistration();

  return {
    permission: Notification.permission,
    subscription: (await pushManager.getSubscription()) ?? undefined,
  };
};

export const subscribeToPush = async () => {
  const registration = await getServiceWorkerRegistration();
  const permission = await Notification.requestPermission();

  if (permission !== "granted") {
    throw new PushNotificationsError(
      permission === "denied"
        ? "Notifications are blocked in this browser"
        : "Notification permission was not granted",
    );
  }

  const pushManager = await getActivePushManager(registration);
  const existingSubscription = await pushManager.getSubscription();
  if (existingSubscription) return existingSubscription;

  try {
    return await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: getApplicationServerKey(),
    });
  } catch (cause) {
    throw new PushNotificationsError("Failed to subscribe this device to push notifications", {
      cause,
    });
  }
};

export const toWebPushSubscriptionInput = (subscription: PushSubscription) => {
  const { endpoint, expirationTime, keys } = subscription.toJSON();
  const { auth, p256dh } = keys ?? {};

  if (!(endpoint && auth && p256dh)) {
    throw new PushNotificationsError("The browser returned an incomplete push subscription");
  }

  return {
    endpoint,
    expirationTime,
    keys: { auth, p256dh },
  };
};

export const registerWebPushSubscription = async (
  subscription: ReturnType<typeof toWebPushSubscriptionInput>,
  signal?: AbortSignal,
) =>
  await Effect.gen(function* () {
    const push = yield* PushRPCClient;

    return yield* push.RegisterWebPushSubscription(subscription);
  }).pipe(Effect.timeout("15 seconds"), Effect.withSpan("registerWebPushSubscription"), (effect) =>
    ReintersectClientRuntime.runPromise(effect, { signal }),
  );

export const unregisterWebPushEndpoint = async (endpoint: string) =>
  await Effect.gen(function* () {
    const push = yield* PushRPCClient;

    return yield* push.UnregisterWebPushSubscription({ endpoint });
  }).pipe(
    Effect.timeout("15 seconds"),
    Effect.withSpan("unregisterWebPushEndpoint"),
    ReintersectClientRuntime.runPromise,
  );

export const unsubscribePushSubscription = async (subscription: PushSubscription) => {
  const unsubscribed = await subscription.unsubscribe();
  if (!unsubscribed) {
    throw new PushNotificationsError("The browser failed to remove its push subscription");
  }
};

export const unregisterCurrentPushSubscription = async () => {
  if (!isPushSupported()) return;

  const { subscription } = await getBrowserPushState();
  if (!subscription) return;

  try {
    await unregisterWebPushEndpoint(subscription.endpoint);
  } finally {
    // Drop the browser subscription even when the unregister RPC fails: the
    // surviving server row then dead-ends on this endpoint and is pruned on
    // the next 404/410 instead of pushing the old account to this device.
    // If unsubscribe() itself also fails, both stay live and that error
    // propagates instead of being masked here.
    await unsubscribePushSubscription(subscription);
  }
};
