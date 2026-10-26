/// <reference lib="WebWorker" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference types="@sveltejs/kit" />

import { normalizeNotificationType, WebPushPayloadSchema } from "@reintersect/effect/schema";
import { captureException, flush, init } from "@sentry/browser";
import { Schema } from "effect";
import { parse } from "superjson";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { ExpirationPlugin } from "workbox-expiration";
import { registerRoute } from "workbox-routing";
import { CacheFirst, StaleWhileRevalidate, Strategy } from "workbox-strategies";
import {
  STAGED_ACCEPTED_MESSAGE,
  STAGED_SYNC_TAG,
} from "$lib/components/chatSurface/staged/stagedChannel";
import { makeStagedWorker } from "$lib/components/chatSurface/staged/stagedWorker";
import {
  notificationTargetUrl,
  toAppPath,
  toNotificationOpenPath,
} from "$lib/components/ui/notificationNavigation";
import {
  decodeBrowserNotificationData,
  isEphemeralNotificationData,
  shouldCloseBrowserNotification,
  toBrowserNotificationArgs,
  toFallbackBrowserNotificationArgs,
} from "$lib/pushNotifications/browserNotification";
import { markPushNotificationRead } from "$lib/pushNotifications/markPushNotificationRead";
import { registerAppShell } from "$lib/pwa/appShell";
import { setBadge } from "$lib/pwa/badge";
import { registerGeneratedBannerCache } from "$lib/pwa/generatedBannerStrategy";
import {
  APOLLO_IMAGE_CACHE_NAME,
  BACKEND_ASSET_CACHE_NAME,
  BACKEND_PREVIEW_CACHE_NAME,
  isApolloImageRequest,
  isAttachmentImageRequest,
  isBackendAssetImageRequest,
  isCacheablePresign,
  isToolkitLogoRequest,
  resolveServiceWorkerApiOrigin,
  runtimeImageResponsePlugin,
  TOOLKIT_LOGO_CACHE_NAME,
  toAssetPresignUrl,
  toolkitLogoResponsePlugin,
} from "$lib/pwa/runtimeImageCache";
import { requestWorkerActivation } from "$lib/pwa/workerActivation";
import { PUBLIC_SENTRY_DSN } from "$env/static/public";
import { build, files, prerendered, version } from "$service-worker";

const API_ORIGIN = resolveServiceWorkerApiOrigin({
  deploymentEnvironment: import.meta.env.APP_DEPLOYMENT_ENV,
  isPlaywright: String(import.meta.env.VITE_PLAYWRIGHT) === "true",
  location: self.location,
});

if (!import.meta.env.DEV) {
  init({
    dsn: PUBLIC_SENTRY_DSN,
    defaultIntegrations: false,
    environment: import.meta.env.APP_DEPLOYMENT_ENV === "production" ? "production" : "development",
    release: import.meta.env.VITE_APP_VERSION,
    tunnel: `${API_ORIGIN}/envelope`,
  });
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "SKIP_WAITING") return;

  event.waitUntil(
    requestWorkerActivation({
      registration: self.registration,
      skipWaiting: () => self.skipWaiting(),
    }).then((outcome) => {
      if (outcome === "installing") event.source?.postMessage({ type: "UPDATE_DEFERRED" });
    }),
  );
});

const stagedWorker = makeStagedWorker({
  apiOrigin: API_ORIGIN,
  registerSync: () => self.registration.sync?.register(STAGED_SYNC_TAG) ?? Promise.resolve(),
});

self.addEventListener("message", (event) => {
  const messageId = stagedWorker.requestedRun(event.data);
  if (messageId === undefined) return;

  event.ports[0]?.postMessage({ type: STAGED_ACCEPTED_MESSAGE });
  event.waitUntil(stagedWorker.run(messageId));
});

self.addEventListener("message", (event) => {
  const messageIds = stagedWorker.requestedAdopt(event.data);
  if (messageIds === undefined) return;

  event.waitUntil(stagedWorker.adopt(messageIds));
});

self.addEventListener("message", (event) => {
  const entries = stagedWorker.requestedHandOff(event.data);
  if (entries === undefined) return;

  event.waitUntil(stagedWorker.handOff(entries));
});

self.addEventListener("sync", (event) => {
  if (event.tag !== STAGED_SYNC_TAG) return;

  event.waitUntil(stagedWorker.sync());
});

/**
 * @param {import("$lib/pushNotifications/browserNotification").BrowserNotificationDismissal} dismissal
 */
const closeMatchingNotifications = async (dismissal) => {
  const notifications = await self.registration.getNotifications();

  for (const notification of notifications) {
    if (shouldCloseBrowserNotification(notification, dismissal)) notification.close();
  }
};

/** @param {PushEvent} event */
const handlePush = async (event) => {
  const windowClients = self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .catch(() => []);

  try {
    const payload = await Promise.resolve()
      .then(() => {
        if (!event.data) throw new Error("Web push payload was missing");
        return Schema.decodeUnknownSync(WebPushPayloadSchema)(parse(event.data.text()));
      })
      .catch(async () => {
        try {
          await self.registration.showNotification(...toFallbackBrowserNotificationArgs());
        } finally {
          captureException(new Error("Web push payload failed validation"), {
            tags: { operation: "web-push-payload-validation" },
          });
          await flush(2000);
        }
        return undefined;
      });
    if (!payload) return;

    const [title, options] = toBrowserNotificationArgs(payload.data);
    const isEphemeral = isEphemeralNotificationData(payload.data.data);

    await closeMatchingNotifications({ idx: payload.dismissedNotificationIds }).catch((error) => {
      // biome-ignore lint/suspicious/noConsole: dismissal cleanup must not block the mandatory visible display
      console.error("Failed to close dismissed push notifications", error);
    });

    await Promise.all([
      isEphemeral
        ? Promise.resolve()
        : setBadge().catch((error) => {
            // biome-ignore lint/suspicious/noConsole: badge synchronization must not reject visible push delivery
            console.error("Failed to update the application badge after push", error);
          }),
      self.registration.showNotification(title, options),
    ]);

    for (const client of await windowClients) {
      client.postMessage({
        type: "prefetchNotification",
        organizationId: payload.data.organizationId,
        redirectUrl: payload.data.redirectUrl,
      });
    }
  } finally {
    for (const client of await windowClients) {
      client.postMessage({ type: "wakeUpZero" });
    }
  }
};

self.addEventListener("push", (event) => {
  event.waitUntil(handlePush(event));
});

/**
 * @param {string | undefined} organizationId
 * @param {string | null | undefined} redirectUrl
 */
const focusOrOpenNotificationTarget = async (
  organizationId,
  redirectUrl,
  notificationId,
  notificationType,
) => {
  const targetPath = toAppPath(redirectUrl, self.location.origin);
  const appPath = toNotificationOpenPath({
    organizationId,
    notificationId,
    notificationType,
    channel: "web_push",
    origin: self.location.origin,
    redirectUrl,
  });
  const targetUrl = new URL(targetPath, self.location.origin).href;
  const windowClients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  const targetClient = windowClients.find((client) => client.url === targetUrl);
  const appClient =
    targetClient ??
    windowClients.find((client) => client.visibilityState === "visible") ??
    windowClients.at(0);
  if (appClient) {
    const focusedClient = await appClient.focus().catch(() => undefined);
    if (focusedClient) {
      if (organizationId && notificationId) {
        focusedClient.postMessage({
          type: "openNotification",
          organizationId,
          targetPath,
          notificationId,
          notificationType: normalizeNotificationType(notificationType),
          channel: "web_push",
        });
      } else {
        await focusedClient.navigate(targetUrl);
      }
      return;
    }
  }

  await self.clients.openWindow(new URL(appPath, self.location.origin).href);
};

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const notificationData = decodeBrowserNotificationData(event.notification.data);
  const markRead =
    notificationData?.ephemeral === true
      ? Promise.resolve()
      : markPushNotificationRead(notificationData?.id, API_ORIGIN).catch((error) => {
          // biome-ignore lint/suspicious/noConsole: service-worker failures are best-effort but observable
          console.error("Failed to mark push notification as read", error);
        });

  event.waitUntil(
    Promise.all([
      focusOrOpenNotificationTarget(
        notificationData?.organizationId,
        notificationTargetUrl({
          data: notificationData,
          redirectUrl: notificationData?.redirectUrl,
        }),
        notificationData?.id,
        notificationData?.notificationType,
      ),
      markRead,
    ]),
  );
});

const precacheManifest = [
  { url: "/", revision: version },
  { url: "/manifest.webmanifest", revision: version },
  ...build.map((url) => ({ url, revision: null })),
  ...files.map((url) => ({ url, revision: version })),
  ...prerendered.map((url) => ({ url, revision: version })),
];

if (!import.meta.env.DEV) {
  const cacheableImageResponsePlugin = new CacheableResponsePlugin({
    statuses: [200],
  });

  registerGeneratedBannerCache();

  // Apollo images are refetched in cors mode (the apollo R2 buckets send
  // Access-Control-Allow-Origin: *), so real statuses are visible and only
  // genuine 200s are ever cached — a transient 404/5xx is never stored.
  registerRoute(
    isApolloImageRequest,
    new StaleWhileRevalidate({
      cacheName: APOLLO_IMAGE_CACHE_NAME,
      plugins: [
        runtimeImageResponsePlugin,
        cacheableImageResponsePlugin,
        new ExpirationPlugin({
          maxEntries: 400,
          maxAgeSeconds: 30 * 24 * 60 * 60,
          purgeOnQuotaError: true,
        }),
      ],
    }),
  );

  // Backend /asset/ images sit behind an authed 302 to a presigned R2 URL,
  // and a credentialed cors fetch may not follow that cross-origin redirect.
  // This strategy asks the backend for the presigned URL as JSON and fetches
  // R2 directly, so real statuses stay visible and only 200s are cached
  // (CacheFirst: asset keys are content-addressed, a new image gets a new
  // URL). Any hop failing falls back to the browser's native behavior.
  class PresignedAssetStrategy extends Strategy {
    async _handle(request, handler) {
      const cached = await handler.cacheMatch(request);
      if (cached) return cached;

      const presign = await fetch(toAssetPresignUrl(request.url), { credentials: "include" });
      if (!presign.ok) return fetch(request);

      const { url, pending } = await presign.json();
      const upstream = await fetch(url, { mode: "cors" });
      if (upstream.ok && isCacheablePresign({ pending })) {
        await handler.cachePut(request, upstream.clone());
      }
      return upstream;
    }
  }

  registerRoute(
    ({ request, url }) => isAttachmentImageRequest({ request, url, apiOrigin: API_ORIGIN }),
    new PresignedAssetStrategy({
      cacheName: BACKEND_ASSET_CACHE_NAME,
      plugins: [
        cacheableImageResponsePlugin,
        new ExpirationPlugin({
          maxEntries: 300,
          maxAgeSeconds: 3 * 24 * 60 * 60,
          purgeOnQuotaError: true,
        }),
      ],
    }),
  );

  registerRoute(
    ({ request, url }) =>
      isBackendAssetImageRequest({ request, url, apiOrigin: API_ORIGIN }) &&
      !isAttachmentImageRequest({ request, url, apiOrigin: API_ORIGIN }),
    new PresignedAssetStrategy({
      cacheName: BACKEND_PREVIEW_CACHE_NAME,
      plugins: [
        cacheableImageResponsePlugin,
        new ExpirationPlugin({
          maxEntries: 300,
          maxAgeSeconds: 3 * 24 * 60 * 60,
          purgeOnQuotaError: true,
        }),
      ],
    }),
  );

  registerRoute(
    ({ request, url }) => isToolkitLogoRequest({ request, url, apiOrigin: API_ORIGIN }),
    new CacheFirst({
      cacheName: TOOLKIT_LOGO_CACHE_NAME,
      plugins: [
        toolkitLogoResponsePlugin,
        cacheableImageResponsePlugin,
        new ExpirationPlugin({
          maxEntries: 200,
          maxAgeSeconds: 30 * 24 * 60 * 60,
          purgeOnQuotaError: true,
        }),
      ],
    }),
  );

  registerAppShell(precacheManifest);
}
