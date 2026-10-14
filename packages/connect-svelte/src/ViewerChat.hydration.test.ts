import type { ComponentProps } from "svelte";
import type { ViewChatPage, ViewChatRow } from "./types";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sveltekit } from "@sveltejs/kit/vite";
import { hydrate, unmount } from "svelte";
import { createServer } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ViewerChatHost from "./ViewerChatHost.test.svelte";
import {
  CHAT_CONVERSATION,
  CHAT_RESOURCES,
  CHAT_ROWS,
  CONVERSATION_CHAT_ROWS,
  MANY_CHAT_ROWS,
  MANY_CHAT_TARGET,
  OPENING_MESSAGE,
  REPLY_MESSAGE,
} from "./viewerChatStoryFixtures";
import { ACTIVE_CIRCLE } from "./viewerStoryFixtures";

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
  preloadCode: vi.fn(),
}));

vi.mock("../../ui/src/lib/components/ui/video-player/loadMediaElements.ts", () => ({
  loadMediaElements: () => Promise.resolve(),
  mediaElementsLoaded: () => false,
}));

type HostProps = ComponentProps<typeof ViewerChatHost>;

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

const LIST_TOP_PX = 0;

const ROW_HEIGHT_PX = 96.5;

const ENTERING = "[@media(scripting:enabled)]:invisible";

const CHAT_SCROLLER = "[data-testid='connect-viewer-chat-scroller']";

const PAGE_SCROLLER = "[data-testid='viewer-scroller']";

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
    vite.ssrLoadModule("/src/ViewerChatHost.test.svelte"),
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

const chatPage = (
  items: ReadonlyArray<ViewChatRow>,
  page: Partial<ViewChatPage> = {},
): ViewChatPage => ({
  items: [...items],
  previousCursor: null,
  nextCursor: null,
  anchorId: null,
  resources: CHAT_RESOURCES,
  ...page,
});

const hostProps = (overrides: Partial<HostProps> = {}): HostProps => ({
  circle: ACTIVE_CIRCLE,
  pages: [chatPage(CHAT_ROWS)],
  target: null,
  fetch: vi.fn<typeof globalThis.fetch>(),
  browser: true,
  ...overrides,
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

const stubLayout = (target: HTMLElement, scrollerSelector: string) => {
  const scroller = target.querySelector<HTMLElement>(scrollerSelector);
  const list = target.querySelector<HTMLElement>("[data-viewer-list]");
  if (scroller === null || list === null) throw new Error("server HTML has no list");

  const contentHeight = LIST_TOP_PX + rowNodes(target).length * ROW_HEIGHT_PX;

  stubRect(scroller, 0, VIEWPORT_PX);
  Object.defineProperty(scroller, "clientHeight", { value: VIEWPORT_PX });
  Object.defineProperty(scroller, "offsetHeight", { value: VIEWPORT_PX });
  Object.defineProperty(scroller, "scrollHeight", { value: contentHeight });
  stubRect(list, LIST_TOP_PX, contentHeight - LIST_TOP_PX);
  for (const [index, row] of rowNodes(target).entries()) {
    stubRect(row, LIST_TOP_PX + index * ROW_HEIGHT_PX, ROW_HEIGHT_PX);
  }

  return { scroller, list, end: contentHeight - VIEWPORT_PX };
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

  const serverRows = rowNodes(target);
  const serverClass = target.querySelector("[data-viewer-list]")?.className ?? "";
  const layout = stubLayout(target, props.conversation ? PAGE_SCROLLER : CHAT_SCROLLER);
  const view = hydrate(ViewerChatHost, { target, props, recover: false });

  views.add(view);

  return { target, serverRows, serverClass, ...layout };
};

const handedOver = (list: HTMLElement) =>
  vi.waitFor(() => expect(list.getAttribute("data-viewer-layout")).toBe("virtual"));

const landed = (list: HTMLElement) =>
  vi.waitFor(() => expect(list.getAttribute("aria-busy")).toBe("false"), { timeout: 10_000 });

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

describe("ViewerChat hydration", () => {
  it("adopts the server HTML without a mismatch or a request", async () => {
    const props = hostProps();
    const { target, serverRows, list } = await hydrateServerHtml(props);
    const bar = target.querySelector("[data-testid='connect-viewer-circle-bar']");

    await handedOver(list);

    expect(bar).not.toBeNull();
    expect(target.querySelector("[data-testid='connect-viewer-circle-bar']")).toBe(bar);
    expect(rowNodes(target)[0]).toBe(serverRows[0]);
    expect(hydrationWarnings()).toEqual([]);
    expect(props.fetch).not.toHaveBeenCalled();
  });

  it("lands on the newest message, then shows the list it served hidden", async () => {
    const { serverClass, scroller, list, end } = await hydrateServerHtml(hostProps());

    expect(serverClass).toContain(ENTERING);

    await handedOver(list);
    await landed(list);

    expect(scroller.scrollTop).toBe(end);
    expect(list.className).not.toContain(ENTERING);
    expect(list.style.visibility).toBe("");
    expect(hydrationWarnings()).toEqual([]);
  });

  it("fades the rows under the circle bar only while the chat is away from its top", async () => {
    const { target, scroller, list } = await hydrateServerHtml(hostProps());
    const fade = target.querySelector("[data-testid='connect-viewer-chat-fade']");

    expect(fade).not.toBeNull();
    expect(fade?.hasAttribute("data-scrolled")).toBe(false);

    await handedOver(list);
    await landed(list);
    scroller.dispatchEvent(new Event("scroll"));

    await vi.waitFor(() => expect(fade?.hasAttribute("data-scrolled")).toBe(true));

    scroller.scrollTop = 0;
    scroller.dispatchEvent(new Event("scroll"));

    await vi.waitFor(() => expect(fade?.hasAttribute("data-scrolled")).toBe(false));
    expect(hydrationWarnings()).toEqual([]);
  });

  it("keeps a linked message marked on the server's node and never jumps to the end", async () => {
    const { target, serverRows, serverClass, scroller, list, end } = await hydrateServerHtml(
      hostProps({
        pages: [chatPage(CHAT_ROWS, { anchorId: OPENING_MESSAGE.messageId })],
        target: OPENING_MESSAGE.messageId,
      }),
    );
    const linked = target.querySelector(`#chat-${OPENING_MESSAGE.messageId}`);

    expect(serverClass).not.toContain(ENTERING);
    expect(linked?.hasAttribute("data-permalink-target")).toBe(true);

    await handedOver(list);
    await landed(list);

    expect(target.querySelector(`#chat-${OPENING_MESSAGE.messageId}`)).toBe(linked);
    expect(serverRows).toContain(linked);
    expect(linked?.hasAttribute("data-permalink-target")).toBe(true);
    expect(scroller.scrollTop).not.toBe(end);
    expect(hydrationWarnings()).toEqual([]);
  });

  it("returns to where the reader was in place of the newest message", async () => {
    const { serverClass, scroller, list, end } = await hydrateServerHtml(
      hostProps({
        pages: [chatPage(MANY_CHAT_ROWS)],
        restore: { id: `entry_${MANY_CHAT_TARGET}`, offset: 12 },
      }),
    );

    expect(serverClass).toContain(ENTERING);

    await handedOver(list);
    await landed(list);

    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(scroller.scrollTop).toBeLessThan(end);
    expect(list.className).not.toContain(ENTERING);
    expect(hydrationWarnings()).toEqual([]);
  });

  it("jumps to a loaded original from its reply line without leaving the page", async () => {
    const { target, list } = await hydrateServerHtml(hostProps());

    await handedOver(list);
    await landed(list);

    const jump = target.querySelector<HTMLAnchorElement>(
      `[data-message-id='${REPLY_MESSAGE.messageId}'] [data-testid='connect-viewer-chat-reply-line'] a`,
    );
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });

    expect(jump).not.toBeNull();
    jump?.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    await vi.waitFor(() =>
      expect(
        target
          .querySelector(`#chat-${OPENING_MESSAGE.messageId}`)
          ?.hasAttribute("data-permalink-target"),
      ).toBe(true),
    );
  });
});

describe("ViewerChatConversation hydration", () => {
  it("adopts the server HTML and stays at the first message", async () => {
    const props = hostProps({
      conversation: CHAT_CONVERSATION,
      pages: [chatPage(CONVERSATION_CHAT_ROWS)],
    });
    const { target, serverRows, serverClass, scroller, list } = await hydrateServerHtml(props);
    const heading = target.querySelector("h1");

    expect(serverClass).not.toContain(ENTERING);

    await handedOver(list);

    const rows = rowNodes(target);

    expect(target.querySelector("h1")).toBe(heading);
    expect(rows).toHaveLength(serverRows.length);
    rows.forEach((row, index) => {
      expect(row).toBe(serverRows[index]);
    });
    expect(scroller.scrollTop).toBe(0);
    expect(hydrationWarnings()).toEqual([]);
    expect(props.fetch).not.toHaveBeenCalled();
  });
});
