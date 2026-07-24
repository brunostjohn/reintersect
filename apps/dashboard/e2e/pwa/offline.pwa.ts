import { expect, test } from "@playwright/test";

const DASHBOARD_ORIGIN = "https://dashboard.reintersect.localhost:1355";

test("the Portless preview installs and serves its offline application shell", async ({
  context,
  page,
}) => {
  const runtimeErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });
  page.on("pageerror", (error) => {
    runtimeErrors.push(error.message);
  });

  await page.goto("/auth");

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });

  const workerState = await page.evaluate(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const registration = registrations.at(0);
    const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');

    return {
      controlled: navigator.serviceWorker.controller !== null,
      isSecureContext,
      manifestHref: manifestLink?.href,
      registrations: registrations.length,
      scope: registration?.scope,
      scriptURL: registration?.active?.scriptURL,
    };
  });

  expect(workerState).toMatchObject({
    isSecureContext: true,
    manifestHref: `${DASHBOARD_ORIGIN}/manifest.webmanifest`,
    registrations: 1,
    scope: `${DASHBOARD_ORIGIN}/`,
    scriptURL: `${DASHBOARD_ORIGIN}/service-worker.js`,
  });

  const manifest = await page.evaluate(async () => {
    const response = await fetch("/manifest.webmanifest");
    return { ok: response.ok, value: await response.json() };
  });
  expect(manifest.ok).toBe(true);
  expect(manifest.value.name).toBe("Reintersect");

  const chrome = await context.newCDPSession(page);
  const [appManifest, installability] = await Promise.all([
    chrome.send("Page.getAppManifest"),
    chrome.send("Page.getInstallabilityErrors"),
  ]);

  expect(appManifest.url).toBe(`${DASHBOARD_ORIGIN}/manifest.webmanifest`);
  expect(
    installability.installabilityErrors.filter(({ errorId }) => errorId !== "in-incognito"),
  ).toEqual([]);

  if (!workerState.controlled) await page.reload();

  await expect
    .poll(async () => await page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);

  const cachedPaths = await page.evaluate(async () => {
    const cacheNames = await caches.keys();
    const cachedRequests = (
      await Promise.all(
        cacheNames.map(async (cacheName) => {
          const cache = await caches.open(cacheName);
          return await cache.keys();
        }),
      )
    ).flat();

    return cachedRequests.map((request) => new URL(request.url).pathname);
  });

  expect(cachedPaths).toContain("/");
  expect(cachedPaths).toContain("/manifest.webmanifest");
  expect(cachedPaths).not.toContain("/_app/version.json");
  expect(cachedPaths.every((path) => !path.startsWith("/auth/"))).toBe(true);
  expect(cachedPaths.every((path) => !path.startsWith("/rpc/"))).toBe(true);

  await context.setOffline(true);
  try {
    const rootOfflineResponse = await page.goto("/");
    expect(rootOfflineResponse?.fromServiceWorker()).toBe(true);

    const offlineResponse = await page.goto("/auth/accept-invite?id=pwa-offline");

    expect(offlineResponse?.fromServiceWorker()).toBe(true);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    expect(page.url()).toBe(`${DASHBOARD_ORIGIN}/auth/accept-invite?id=pwa-offline`);
    await expect(page.getByText("Drawing the circles closer")).toBeVisible();
  } finally {
    await context.setOffline(false);
  }

  expect(
    runtimeErrors.filter(
      (message) =>
        message.includes("service-worker") ||
        message.includes("ServiceWorker") ||
        message.includes("dynamically imported module"),
    ),
  ).toEqual([]);
});
