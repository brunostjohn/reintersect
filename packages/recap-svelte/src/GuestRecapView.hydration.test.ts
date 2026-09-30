import type { ComponentProps } from "svelte";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sveltekit } from "@sveltejs/kit/vite";
import { flushSync, hydrate, unmount } from "svelte";
import { createServer } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import GuestRecapView from "./GuestRecapView.svelte";
import { guestRecapFixture } from "./recapFixtures";
import { apolloRecapImages } from "./recapImages";

type GuestRecapProps = ComponentProps<typeof GuestRecapView>;

const PACKAGE_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const ORIGIN = "https://apollo.cdn.test";

const SSR_INLINE = [
  /^@reintersect\//,
  /svelte/,
  "bits-ui",
  "runed",
  "mode-watcher",
  "paneforge",
  "formsnap",
  "layerchart",
  "virtua",
];

const serverSide = createServer({
  root: PACKAGE_ROOT,
  configFile: false,
  logLevel: "silent",
  appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [sveltekit()],
  ssr: { noExternal: SSR_INLINE },
}).then(async (vite) => {
  const [{ render }, { default: ServerView }] = await Promise.all([
    vite.ssrLoadModule("svelte/server"),
    vite.ssrLoadModule("/src/GuestRecapView.svelte"),
  ]);

  return {
    vite,
    renderBody: (props: GuestRecapProps): string => render(ServerView, { props }).body,
  };
});

const views = new Set<ReturnType<typeof hydrate>>();

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const hydrationWarnings = () =>
  vi
    .mocked(console.warn)
    .mock.calls.map((call) => call.join(" "))
    .filter((line) => line.includes("hydration_"));

const hydrateServerHtml = async (props: GuestRecapProps) => {
  const { renderBody } = await serverSide;
  const target = document.createElement("div");

  target.innerHTML = renderBody(props);
  document.body.append(target);

  const heading = target.querySelector("h1");
  const view = hydrate(GuestRecapView, { target, props, recover: false });

  views.add(view);

  return { target, heading };
};

beforeAll(async () => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  await serverSide;
});

beforeEach(() => {
  vi.spyOn(console, "warn");
});

afterEach(() => {
  for (const view of views) void unmount(view);
  views.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await (await serverSide).vite.close();
});

describe("GuestRecapView hydration", () => {
  it.each([
    ["a titled call", guestRecapFixture()],
    ["an untitled call", guestRecapFixture({ title: null })],
  ])("adopts the server HTML of %s without a mismatch", async (_label, recap) => {
    const { target, heading } = await hydrateServerHtml({ recap });

    expect(heading).not.toBeNull();
    expect(target.querySelector("h1")).toBe(heading);
    expect(hydrationWarnings()).toEqual([]);
  });

  it("keeps avatar URLs identical on both sides", async () => {
    const recap = guestRecapFixture();
    const participants = recap.participants.map((person) =>
      person.id === "ada"
        ? { ...person, image: "users/ada.png", imageTransformedAt: 1_756_000_000_000 }
        : person,
    );

    const { target, heading } = await hydrateServerHtml({
      recap: { ...recap, participants },
      images: apolloRecapImages(ORIGIN),
    });

    expect(target.querySelector("h1")).toBe(heading);
    expect(hydrationWarnings()).toEqual([]);
  });

  it("switches the start time to the viewer's zone in the frame after hydration", async () => {
    const props = { recap: guestRecapFixture() };
    const { renderBody } = await serverSide;

    expect(renderBody(props)).toMatch(/UTC/);

    const { target } = await hydrateServerHtml(props);

    flushSync();

    expect(target.querySelector("main header")?.textContent).toMatch(/UTC/);

    await vi.waitFor(() =>
      expect(target.querySelector("main header")?.textContent).not.toMatch(/UTC/),
    );
    expect(hydrationWarnings()).toEqual([]);
  });

  it("adopts a filtered summary view without a mismatch", async () => {
    const { target } = await hydrateServerHtml({ recap: guestRecapFixture(), view: "next-steps" });

    expect(target.querySelector("h1")).not.toBeNull();
    expect(hydrationWarnings()).toEqual([]);
  });

  it("defines each participant's face once and points every avatar at it", async () => {
    const recap = guestRecapFixture();
    const { target } = await hydrateServerHtml({ recap });

    const faces = Array.from(target.querySelectorAll("symbol"), (symbol) => symbol.id);
    const avatars = Array.from(target.querySelectorAll("svg > use"), (use) =>
      use.getAttribute("href"),
    );

    expect(faces).toHaveLength(recap.participants.length);
    expect(new Set(faces).size).toBe(faces.length);
    expect(avatars.length).toBeGreaterThan(0);
    expect(avatars.every((href) => faces.some((id) => href === `#${id}`))).toBe(true);
    expect(target.querySelector("[data-facehash]")).toBeNull();
    expect(hydrationWarnings()).toEqual([]);
  });
});
