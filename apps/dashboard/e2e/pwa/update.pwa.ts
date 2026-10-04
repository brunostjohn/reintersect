import type { ChildProcess } from "node:child_process";
import type { Page } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "@playwright/test";
import { createAuthFixture } from "./authFixture";

const PREVIEW_PORT = process.env.STACK_E2E_DASHBOARD_PORT;
if (!PREVIEW_PORT) throw new Error("Run PWA tests through pnpm stack e2e");
const PREVIEW_ORIGIN = `http://127.0.0.1:${PREVIEW_PORT}`;
const VERSION_A = "e2e-update-a";
const VERSION_B = "e2e-update-b";

const buildEntries = { a: "", b: "" };

const paths = { dashboard: "", output: "", stash: "" };
const authFixture = { close: async () => {} };

const preview: { process: ChildProcess | null; build: "a" | "b" | null } = {
  process: null,
  build: null,
};

const isPreviewReachable = () =>
  fetch(`${PREVIEW_ORIGIN}/favicon.png`)
    .then(() => true)
    .catch(() => false);

const waitForPreview = async (reachable: boolean) => {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if ((await isPreviewReachable()) === reachable) return;
    await delay(250);
  }
  throw new Error(`preview never became ${reachable ? "reachable" : "free"}`);
};

const startPreview = async () => {
  preview.process = spawn(
    "pnpm",
    ["exec", "vite", "preview", "--host", "127.0.0.1", "--port", PREVIEW_PORT, "--strictPort"],
    { cwd: paths.dashboard, detached: true, stdio: "ignore" },
  );
  await waitForPreview(true);
};

const stopPreview = async () => {
  const child = preview.process;
  preview.process = null;
  if (!child?.pid) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {}
  await waitForPreview(false);
};

const buildInto = (version: string, stash: string) => {
  execFileSync("pnpm", ["run", "build"], {
    cwd: paths.dashboard,
    env: { ...process.env, PWA_PREVIEW: "true", KIT_VERSION_NAME: version },
    stdio: "pipe",
  });
  rmSync(stash, { recursive: true, force: true });
  cpSync(paths.output, stash, { recursive: true });
};

const serveBuild = async (build: "a" | "b") => {
  if (preview.build === build) return;
  await stopPreview();
  rmSync(paths.output, { recursive: true, force: true });
  cpSync(join(paths.stash, build), paths.output, { recursive: true });
  preview.build = build;
  await startPreview();
};

const isControlled = (page: Page) =>
  page.evaluate(() => navigator.serviceWorker.controller !== null).catch(() => false);

const documentOrigin = (page: Page) => page.evaluate(() => performance.timeOrigin);

const precacheRevision = (page: Page) =>
  page
    .evaluate(async () => {
      for (const name of await caches.keys()) {
        if (!name.includes("precache")) continue;
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const url = new URL(request.url);
          if (url.pathname === "/") return url.searchParams.get("__WB_REVISION__");
        }
      }
      return null;
    })
    .catch(() => null);

const trackServiceWorkerErrors = (page: Page) => {
  const errors: string[] = [];
  const remember = (message: string) => {
    if (
      message.includes("service-worker") ||
      message.includes("ServiceWorker") ||
      message.includes("dynamically imported module")
    )
      errors.push(message);
  };
  page.on("console", (message) => {
    if (message.type() === "error") remember(message.text());
  });
  page.on("pageerror", (error) => remember(error.message));
  return errors;
};

const expectLoginBuild = async (page: Page, build: "a" | "b") => {
  await expect
    .poll(() =>
      page
        .evaluate(
          (entry) =>
            performance
              .getEntriesByType("resource")
              .some((resource) => new URL(resource.name).pathname.endsWith(`/entry/${entry}`)),
          buildEntries[build],
        )
        .catch(() => false),
    )
    .toBe(true);
  await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
};

const installAndControl = async (page: Page) => {
  await page.goto(`${PREVIEW_ORIGIN}/auth`);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await isControlled(page))) await page.reload();
  await expect.poll(() => isControlled(page), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => precacheRevision(page), { timeout: 20_000 }).toBe(VERSION_A);
  await expectLoginBuild(page, "a");
};

const deployAndAwaitWaiting = async (page: Page) => {
  await serveBuild("b");
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update().catch(() => {});
  });
  await expect(page.getByRole("button", { name: "Refresh" })).toBeVisible({ timeout: 30_000 });
};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  paths.dashboard = join(dirname(test.info().file), "..", "..");
  paths.output = join(paths.dashboard, ".svelte-kit", "output");
  paths.stash = join(paths.dashboard, ".svelte-kit", "pwa-update-e2e");

  if (await isPreviewReachable())
    throw new Error(
      `${PREVIEW_ORIGIN} is already serving; the stack must own the PWA preview port`,
    );

  mkdirSync(paths.stash, { recursive: true });
  buildInto(VERSION_A, join(paths.stash, "a"));
  buildInto(VERSION_B, join(paths.stash, "b"));
  for (const build of ["a", "b"] as const) {
    const entry = readdirSync(
      join(paths.stash, build, "client", "_app", "immutable", "entry"),
    ).find((name) => name.startsWith("app.") && name.endsWith(".js"));
    if (!entry) throw new Error(`Missing app entry for build ${build}`);
    buildEntries[build] = entry;
  }
  expect(buildEntries.a).not.toBe(buildEntries.b);
  authFixture.close = await createAuthFixture(PREVIEW_ORIGIN);
  await serveBuild("a");
});

test.afterAll(async () => {
  await authFixture.close();
  await stopPreview();
  if (paths.stash) rmSync(paths.stash, { recursive: true, force: true });
});

test.beforeEach(async () => {
  await serveBuild("a");
});

test("reloading beside the waiting worker never loops, and one toast click lands on the new build", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const serviceWorkerErrors = trackServiceWorkerErrors(page);

  await installAndControl(page);
  await deployAndAwaitWaiting(page);

  const originBeforeReload = await documentOrigin(page);
  await page.reload();
  await expect.poll(() => isControlled(page), { timeout: 20_000 }).toBe(true);
  await expectLoginBuild(page, "b");
  const originAfterReload = await documentOrigin(page);
  expect(originAfterReload).not.toBe(originBeforeReload);
  expect(await precacheRevision(page)).toBe(VERSION_A);

  await delay(2500);
  expect(await documentOrigin(page)).toBe(originAfterReload);
  expect(await precacheRevision(page)).toBe(VERSION_A);

  const refresh = page.getByRole("button", { name: "Refresh" });
  await expect(refresh).toBeVisible();
  const originBeforeClick = await documentOrigin(page);

  await refresh.click();

  await expect.poll(() => precacheRevision(page), { timeout: 20_000 }).toBe(VERSION_B);
  expect(await documentOrigin(page)).not.toBe(originBeforeClick);
  expect(new URL(page.url()).pathname).toBe("/auth");
  await expect(page.getByRole("button", { name: "Refresh" })).toBeHidden();
  await expectLoginBuild(page, "b");
  expect(serviceWorkerErrors).toEqual([]);
});

test("a client-side navigation beside the waiting worker becomes a full load of the destination on the new build", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const serviceWorkerErrors = trackServiceWorkerErrors(page);

  await installAndControl(page);
  await deployAndAwaitWaiting(page);

  const destination = `${PREVIEW_ORIGIN}/auth/accept-invite?id=pwa-nav`;
  const originBeforeNavigation = await documentOrigin(page);
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "/auth/accept-invite?id=pwa-nav";
    document.body.appendChild(link);
    link.click();
  });

  await expect.poll(() => precacheRevision(page), { timeout: 20_000 }).toBe(VERSION_B);
  expect(page.url()).toBe(destination);
  expect(await documentOrigin(page)).not.toBe(originBeforeNavigation);
  expect(await isControlled(page)).toBe(true);
  expect(serviceWorkerErrors).toEqual([]);
});

test("a hidden tab auto-applies the waiting update onto the new build", async ({ page }) => {
  test.setTimeout(120_000);
  const serviceWorkerErrors = trackServiceWorkerErrors(page);

  await installAndControl(page);
  await deployAndAwaitWaiting(page);

  const originBeforeHidden = await documentOrigin(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });

  await expect.poll(() => precacheRevision(page), { timeout: 30_000 }).toBe(VERSION_B);
  expect(await documentOrigin(page)).not.toBe(originBeforeHidden);
  expect(new URL(page.url()).pathname).toBe("/auth");
  expect(await isControlled(page)).toBe(true);
  expect(serviceWorkerErrors).toEqual([]);
});

test("dismissing the update keeps the app usable and a refresh boots the deployed build", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = trackServiceWorkerErrors(page);
  await installAndControl(page);
  await deployAndAwaitWaiting(page);
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(page.getByRole("button", { name: "Refresh" })).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
  await page.reload();
  await expectLoginBuild(page, "b");
  expect(errors).toEqual([]);
});

test("activating in one app tab reloads both tabs onto the new build", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await installAndControl(page);
  const second = await context.newPage();
  await second.goto(`${PREVIEW_ORIGIN}/auth`);
  await expectLoginBuild(second, "a");
  const firstOrigin = await documentOrigin(page);
  const secondOrigin = await documentOrigin(second);
  await deployAndAwaitWaiting(page);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expectLoginBuild(page, "b");
  await expectLoginBuild(second, "b");
  expect(await documentOrigin(page)).not.toBe(firstOrigin);
  expect(await documentOrigin(second)).not.toBe(secondOrigin);
});
