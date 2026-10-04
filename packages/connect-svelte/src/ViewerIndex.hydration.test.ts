import type { ComponentProps } from "svelte";
import type { ViewConversationPage, ViewConversationSummary } from "./types";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sveltekit } from "@sveltejs/kit/vite";
import { hydrate, unmount } from "svelte";
import { createServer } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ViewerIndexHost from "./ViewerIndexHost.test.svelte";
import { LINKED_PREVIEW_SUMMARY, RICH_RESOURCES } from "./viewerContentFixtures";
import { ACTIVE_CIRCLE, CONVERSATIONS } from "./viewerStoryFixtures";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));

type HostProps = ComponentProps<typeof ViewerIndexHost>;

const PACKAGE_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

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

const VIEWPORT_PX = 600;

const LIST_TOP_PX = 240;

const CARD_HEIGHT_PX = 320;

const BANNER = "[data-testid='connect-viewer-conversion-banner']";

const LINKED_CARDS: ReadonlyArray<ViewConversationSummary> = [
  LINKED_PREVIEW_SUMMARY,
  ...CONVERSATIONS,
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
  const [{ render }, { default: ServerHost }] = await Promise.all([
    vite.ssrLoadModule("svelte/server"),
    vite.ssrLoadModule("/src/ViewerIndexHost.test.svelte"),
  ]);

  return {
    vite,
    renderBody: (props: HostProps): string => render(ServerHost, { props }).body,
  };
});

const views = new Set<ReturnType<typeof hydrate>>();

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const indexPage = (items: ReadonlyArray<ViewConversationSummary>): ViewConversationPage => ({
  items: [...items],
  newerCursor: null,
  olderCursor: null,
  anchorId: null,
  resources: RICH_RESOURCES,
});

const hostProps = (): HostProps => ({
  circle: ACTIVE_CIRCLE,
  pages: [indexPage(LINKED_CARDS)],
  fetch: vi.fn<typeof globalThis.fetch>(),
  browser: true,
});

const rect = (top: number, height: number) => ({
  top,
  height,
  bottom: top + height,
  left: 0,
  right: 720,
  width: 720,
  x: 0,
  y: top,
  toJSON: () => ({}),
});

const stubRect = (element: Element, top: number, height: number) =>
  Object.defineProperty(element, "getBoundingClientRect", { value: () => rect(top, height) });

const rowNodes = (target: HTMLElement) =>
  Array.from(target.querySelectorAll<HTMLElement>("[data-viewer-list] > [data-vrow-key]"));

const stubLayout = (target: HTMLElement) => {
  const scroller = target.querySelector<HTMLElement>("[data-testid='viewer-scroller']");
  const list = target.querySelector<HTMLElement>("[data-viewer-list]");
  if (scroller === null || list === null) throw new Error("server HTML has no list");

  stubRect(scroller, 0, VIEWPORT_PX);
  Object.defineProperty(scroller, "clientHeight", { value: VIEWPORT_PX });
  Object.defineProperty(scroller, "offsetHeight", { value: VIEWPORT_PX });
  stubRect(list, LIST_TOP_PX, rowNodes(target).length * CARD_HEIGHT_PX);
  for (const [index, row] of rowNodes(target).entries()) {
    stubRect(row, LIST_TOP_PX + index * CARD_HEIGHT_PX, CARD_HEIGHT_PX);
  }

  return { list };
};

const hydrationWarnings = () =>
  vi
    .mocked(console.warn)
    .mock.calls.map((call) => call.join(" "))
    .filter((line) => line.includes("hydration_"));

const hydrateServerHtml = async (props: HostProps) => {
  const { renderBody } = await serverSide;
  const target = document.createElement("div");

  target.innerHTML = renderBody({ ...props, browser: false });
  document.body.append(target);

  const serverCards = Array.from(
    target.querySelectorAll<HTMLElement>("[data-testid='connect-viewer-card']"),
  );
  const serverBanner = target.querySelector(BANNER);
  const layout = stubLayout(target);
  const view = hydrate(ViewerIndexHost, { target, props, recover: false });

  views.add(view);

  return { target, serverCards, serverBanner, ...layout };
};

const handedOver = (list: HTMLElement) =>
  vi.waitFor(() => expect(list.getAttribute("data-viewer-layout")).toBe("virtual"));

beforeAll(async () => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  Object.defineProperty(Element.prototype, "scrollTo", {
    configurable: true,
    value(this: Element, options: ScrollToOptions) {
      this.scrollTop = options.top ?? this.scrollTop;
    },
  });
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
  Reflect.deleteProperty(Element.prototype, "scrollTo");
  vi.unstubAllGlobals();
  await (await serverSide).vite.close();
});

describe("ViewerIndex hydration", () => {
  it("adopts cards whose previews carry links, mentions and reference chips", async () => {
    const props = hostProps();
    const { target, serverCards, list } = await hydrateServerHtml(props);

    await handedOver(list);

    const cards = Array.from(
      target.querySelectorAll<HTMLElement>("[data-testid='connect-viewer-card']"),
    );

    expect(serverCards).toHaveLength(LINKED_CARDS.length);
    expect(cards).toHaveLength(serverCards.length);
    cards.forEach((card, index) => {
      expect(card).toBe(serverCards[index]);
    });
    expect(hydrationWarnings()).toEqual([]);
    expect(props.fetch).not.toHaveBeenCalled();
  });

  it("keeps the server's conversion banner on the same node through hydration", async () => {
    const { target, serverBanner, list } = await hydrateServerHtml(hostProps());

    await handedOver(list);

    expect(serverBanner).not.toBeNull();
    expect(target.querySelector(BANNER)).toBe(serverBanner);
    expect(serverBanner?.parentElement?.dataset.testid).toBe("connect-viewer-masthead");
    expect(target.querySelector("[data-testid='connect-viewer-header']")?.parentElement).toBe(
      serverBanner?.parentElement,
    );
    expect(target.querySelectorAll("[data-testid='connect-viewer-cta']")).toHaveLength(1);
    expect(hydrationWarnings()).toEqual([]);
  });

  it("links every card through its title and keeps the preview's own links apart", async () => {
    const { target, list } = await hydrateServerHtml(hostProps());

    await handedOver(list);

    const linked = target.querySelector<HTMLElement>("[data-testid='connect-viewer-card']");
    const titleLink = linked?.querySelector<HTMLAnchorElement>("h2 > a");
    const runbook = linked?.querySelector<HTMLAnchorElement>(
      "a[href='https://www.example.com/runbook']",
    );

    expect(titleLink?.getAttribute("href")).toBe("/connect/conn_story/key_story/c/post_linked");
    expect(titleLink?.textContent?.trim()).toBe(LINKED_PREVIEW_SUMMARY.title);
    expect(runbook).not.toBeNull();
    expect(runbook?.closest("h2")).toBeNull();
    expect(runbook?.closest("[inert]")).not.toBeNull();
    expect(hydrationWarnings()).toEqual([]);
  });
});
