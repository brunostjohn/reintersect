import type { ComponentProps } from "svelte";
import type { ViewReplyPage, ViewReplyRow, ViewResources } from "./types";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sveltekit } from "@sveltejs/kit/vite";
import { Record } from "effect";
import { flushSync, hydrate, unmount } from "svelte";
import { createServer } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import ViewerConversationHost from "./ViewerConversationHost.test.svelte";
import { CALL_THREAD, CALLS_CONVERSATION, SCHEDULED_CALL } from "./viewerCallFixtures";
import {
  BLOCK_REPLIES,
  PREVIEW_CONVERSATION,
  PREVIEW_REPLIES,
  PREVIEW_RESOURCES,
  RICH_CONVERSATION,
  RICH_REPLIES,
  RICH_RESOURCES,
} from "./viewerContentFixtures";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import {
  ACTIVE_CIRCLE,
  CONVERSATION,
  MARA_REPLY,
  NESTED_REPLIES,
  RESOLVED_EVENT,
} from "./viewerStoryFixtures";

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

type HostProps = ComponentProps<typeof ViewerConversationHost>;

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

const LIST_TOP_PX = 180;

const ROW_HEIGHT_PX = 96.5;

const THREAD: ReadonlyArray<ViewReplyRow> = [MARA_REPLY, ...NESTED_REPLIES, RESOLVED_EVENT];

const POST_MENTION = "h1 ~ * [data-mention-type='post']";

const BANNER = "[data-testid='connect-viewer-conversion-banner']";

const KEYED_AVATAR = "/connect/avatar/actor_mara/avatar-key";

const AUTHOR_FACE = `img[src="https://api.test${KEYED_AVATAR}"]`;

const MENTION_AVATAR = "/connect/avatar/actor_mara/mention-key";

const QUOTE_AVATAR = "/connect/avatar/actor_aaron/quote-key";

const MENTION_FACE = `[data-mention-type='person'] img[src="https://api.test${MENTION_AVATAR}"]`;

const QUOTE_FACE = `img[src="https://api.test${QUOTE_AVATAR}"]`;

const faceLayers = (face: Element) =>
  face.hasAttribute("data-face")
    ? face.querySelectorAll(":scope > span, :scope > img").length
    : face.querySelectorAll("img, [data-facehash]").length;

const stackFaces = (root: ParentNode) =>
  Array.from(root.querySelectorAll("[data-face-stack] > [data-face-slot]"), (slot) => ({
    slot,
    face: slot.firstElementChild,
  }));

const WORKSPACE_TILE = `[data-face][aria-label="${ACTIVE_CIRCLE.hostWorkspaceName}"]`;

const workspaceTiles = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>(WORKSPACE_TILE));

const FACE_RESOURCES = {
  ...RICH_RESOURCES,
  mentions: Record.map(RICH_RESOURCES.mentions, (mention) =>
    mention.kind === "person" ? { ...mention, avatarUrl: MENTION_AVATAR } : mention,
  ),
  quotes: Record.map(RICH_RESOURCES.quotes, (quote) =>
    quote.visible ? { ...quote, authorAvatarUrl: QUOTE_AVATAR } : quote,
  ),
} satisfies ViewResources;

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
    vite.ssrLoadModule("/src/ViewerConversationHost.test.svelte"),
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

const replyPage = (
  items: ReadonlyArray<ViewReplyRow>,
  { anchorId = null, resources = EMPTY_VIEWER_RESOURCES }: Partial<ViewReplyPage> = {},
): ViewReplyPage => ({
  items: [...items],
  previousCursor: null,
  nextCursor: null,
  anchorId,
  resources,
});

const hostProps = (overrides: Partial<HostProps> = {}): HostProps => ({
  circle: ACTIVE_CIRCLE,
  conversation: CONVERSATION,
  pages: [replyPage(THREAD)],
  target: null,
  fetch: vi.fn<typeof globalThis.fetch>(),
  browser: true,
  ...overrides,
});

const phoneMedia = (media: string) => ({
  matches: true,
  media,
  onchange: null,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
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
  stubRect(list, LIST_TOP_PX, rowNodes(target).length * ROW_HEIGHT_PX);
  for (const [index, row] of rowNodes(target).entries()) {
    stubRect(row, LIST_TOP_PX + index * ROW_HEIGHT_PX, ROW_HEIGHT_PX);
  }

  return { scroller, list };
};

const hydrationWarnings = () =>
  vi
    .mocked(console.warn)
    .mock.calls.map((call) => call.join(" "))
    .filter((line) => line.includes("hydration_"));

const hydrateServerHtml = async <TServer = undefined>(
  props: HostProps,
  inspectServerHtml?: (target: HTMLElement) => TServer,
) => {
  const { renderBody } = await serverSide;
  const target = document.createElement("div");

  target.innerHTML = renderBody({ ...props, browser: false });
  document.body.append(target);

  const serverRows = rowNodes(target);
  const server = inspectServerHtml?.(target);
  const layout = stubLayout(target);
  const view = hydrate(ViewerConversationHost, { target, props, recover: false });

  views.add(view);

  return { target, serverRows, server, ...layout };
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

describe("ViewerConversation hydration", () => {
  it.each([
    ["a thread with a decision and events", hostProps()],
    [
      "rich content with media, mentions and quotes",
      hostProps({
        conversation: RICH_CONVERSATION,
        pages: [replyPage(RICH_REPLIES, { resources: RICH_RESOURCES })],
      }),
    ],
    [
      "tables and a live embed",
      hostProps({
        conversation: RICH_CONVERSATION,
        pages: [replyPage(BLOCK_REPLIES, { resources: RICH_RESOURCES })],
      }),
    ],
    [
      "calls under the post and call events in the thread",
      hostProps({ conversation: CALLS_CONVERSATION, pages: [replyPage(CALL_THREAD)] }),
    ],
    [
      "reaction chips, crawled link previews and a Screen Studio embed",
      hostProps({
        conversation: PREVIEW_CONVERSATION,
        pages: [replyPage(PREVIEW_REPLIES, { resources: PREVIEW_RESOURCES })],
      }),
    ],
  ])("adopts the server HTML of %s without a mismatch or a request", async (_label, props) => {
    const { target, list } = await hydrateServerHtml(props);
    const heading = target.querySelector("h1");
    const banner = target.querySelector(BANNER);

    await handedOver(list);

    expect(heading).not.toBeNull();
    expect(target.querySelector("h1")).toBe(heading);
    expect(banner).not.toBeNull();
    expect(target.querySelector(BANNER)).toBe(banner);
    expect(banner?.parentElement?.dataset.testid).toBe("connect-viewer-masthead");
    expect(target.querySelector("[data-testid='connect-viewer-breadcrumb']")?.parentElement).toBe(
      banner?.parentElement,
    );
    expect(hydrationWarnings()).toEqual([]);
    expect(props.fetch).not.toHaveBeenCalled();
  });

  it("keeps the server-painted reaction tints on the same nodes once the colour map loads", async () => {
    const paint = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");
    const { target, list, server } = await hydrateServerHtml(
      hostProps({
        conversation: PREVIEW_CONVERSATION,
        pages: [replyPage(PREVIEW_REPLIES, { resources: PREVIEW_RESOURCES })],
      }),
      (html) => {
        const painted = Array.from(
          html.querySelectorAll<HTMLElement>(".viewer-reaction-glass"),
          (glass) => ({
            glass,
            edge: glass.style.getPropertyValue("--emoji-edge"),
            tint: glass.querySelector<HTMLElement>(".viewer-reaction-tint")?.style.background,
          }),
        );

        paint.mockClear();
        return painted;
      },
    );

    expect(server?.find(({ edge }) => edge !== "")?.tint).toContain("linear-gradient");

    await handedOver(list);
    await vi.waitFor(
      () =>
        expect(paint).toHaveBeenCalledWith(
          "--emoji-edge",
          server?.find(({ edge }) => edge !== "")?.edge,
        ),
      { timeout: 10_000 },
    );
    flushSync();

    const glasses = Array.from(target.querySelectorAll<HTMLElement>(".viewer-reaction-glass"));

    expect(glasses).toHaveLength(PREVIEW_CONVERSATION.reactions.length);
    glasses.forEach((glass, index) => {
      expect(glass).toBe(server?.[index]?.glass);
      expect(glass.style.getPropertyValue("--emoji-edge")).toBe(server?.[index]?.edge);
      expect(glass.querySelector<HTMLElement>(".viewer-reaction-tint")?.style.background).toBe(
        server?.[index]?.tint,
      );
    });
    expect(hydrationWarnings()).toEqual([]);
  });

  it("keeps the crawled poster and the Screen Studio poster on the server's nodes", async () => {
    const { target, list, server } = await hydrateServerHtml(
      hostProps({
        conversation: PREVIEW_CONVERSATION,
        pages: [replyPage(PREVIEW_REPLIES, { resources: PREVIEW_RESOURCES })],
      }),
      (html) => ({
        card: html.querySelector("[data-web-card] img"),
        poster: html.querySelector("[data-embed='screenStudio'] img"),
        play: html.querySelector("[data-embed='screenStudio'] button[data-embed-play]"),
      }),
    );

    expect(server?.card).not.toBeNull();
    expect(server?.poster).not.toBeNull();
    expect(server?.play).not.toBeNull();

    await handedOver(list);

    expect(target.querySelector("[data-web-card] img")).toBe(server?.card);
    expect(target.querySelector("[data-embed='screenStudio'] img")).toBe(server?.poster);
    expect(target.querySelector("[data-embed='screenStudio'] button[data-embed-play]")).toBe(
      server?.play,
    );
    expect(hydrationWarnings()).toEqual([]);
  });

  it("hands the in-flow rows to the virtualizer without moving or recreating them", async () => {
    const { target, serverRows, list } = await hydrateServerHtml(hostProps());

    expect(serverRows).toHaveLength(THREAD.length);

    await handedOver(list);

    const rows = rowNodes(target);

    expect(rows).toHaveLength(serverRows.length);
    rows.forEach((row, index) => {
      expect(row).toBe(serverRows[index]);
      expect(row.style.top).toBe(`${index * ROW_HEIGHT_PX}px`);
    });
    expect(list.style.height).toBe(`${THREAD.length * ROW_HEIGHT_PX}px`);
    expect(hydrationWarnings()).toEqual([]);
  });

  it("hydrates the desktop chips at phone width, then swaps mentions to their phone form", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(phoneMedia);
    const props = hostProps({
      conversation: RICH_CONVERSATION,
      pages: [replyPage(RICH_REPLIES, { resources: RICH_RESOURCES })],
    });
    const serverHtml = document.createElement("div");

    serverHtml.innerHTML = (await serverSide).renderBody({ ...props, browser: false });

    const { target, list } = await hydrateServerHtml(props);

    expect(serverHtml.querySelector(POST_MENTION)?.tagName).toBe("A");
    expect(hydrationWarnings()).toEqual([]);

    flushSync();

    expect(target.querySelector(POST_MENTION)?.tagName).toBe("BUTTON");

    await handedOver(list);

    expect(hydrationWarnings()).toEqual([]);
    expect(props.fetch).not.toHaveBeenCalled();
  });

  it("serves call times in UTC, then swaps them to the reader's clock on the same node", async () => {
    const { target, list, server } = await hydrateServerHtml(
      hostProps({ conversation: CALLS_CONVERSATION, pages: [replyPage(CALL_THREAD)] }),
      (html) => {
        const card = html.querySelector(`#call-${SCHEDULED_CALL.id}`);

        return { card, text: card?.textContent ?? "" };
      },
    );

    expect(server?.text).toContain("Oct 8, 2026");

    await handedOver(list);

    const card = target.querySelector(`#call-${SCHEDULED_CALL.id}`);

    expect(card).not.toBeNull();
    expect(card).toBe(server?.card);
    expect(card?.textContent).not.toContain("Oct 8, 2026");
    expect(hydrationWarnings()).toEqual([]);
  });

  it("keeps the server's face images on the same nodes through hydration and the handover", async () => {
    const { target, list, server } = await hydrateServerHtml(
      hostProps({
        conversation: {
          ...CONVERSATION,
          author: { ...CONVERSATION.author, avatarUrl: KEYED_AVATAR },
        },
        pages: [
          replyPage([{ ...MARA_REPLY, author: { ...MARA_REPLY.author, avatarUrl: KEYED_AVATAR } }]),
        ],
      }),
      (html) => Array.from(html.querySelectorAll<HTMLImageElement>(AUTHOR_FACE)),
    );

    expect(server).toHaveLength(2);

    await handedOver(list);

    const faces = Array.from(target.querySelectorAll<HTMLImageElement>(AUTHOR_FACE));

    expect(faces).toHaveLength(2);
    faces.forEach((image, index) => {
      expect(image).toBe(server?.[index]);
      expect(image.style.display).toBe("");
    });
    expect(hydrationWarnings()).toEqual([]);
  });

  it("serves the faces inside bodies, person mentions and quote authors, as visible images", async () => {
    const { target, list, server } = await hydrateServerHtml(
      hostProps({
        conversation: { ...RICH_CONVERSATION, resources: FACE_RESOURCES },
        pages: [replyPage(RICH_REPLIES, { resources: FACE_RESOURCES })],
      }),
      (html) => ({
        mention: html.querySelector<HTMLImageElement>(MENTION_FACE),
        quote: html.querySelector<HTMLImageElement>(QUOTE_FACE),
      }),
    );

    expect(server?.mention?.style.display).toBe("");
    expect(server?.quote?.style.display).toBe("");

    await handedOver(list);

    expect(target.querySelector(MENTION_FACE)).not.toBeNull();
    expect(target.querySelector(QUOTE_FACE)).not.toBeNull();
    expect(hydrationWarnings()).toEqual([]);
  });

  it("clips and isolates every stacked face and leaves one layer per face once images settle", async () => {
    const participants = [
      { ...CONVERSATION.author, id: "actor_photo", avatarUrl: KEYED_AVATAR },
      { ...MARA_REPLY.author, id: "actor_ada", name: "Ada Park" },
      CONVERSATION.author,
    ];
    const { target, list, server } = await hydrateServerHtml(
      hostProps({ conversation: { ...CONVERSATION, participants } }),
      (html) =>
        stackFaces(html).map(({ slot, face }) => ({
          slot: slot.className,
          face: face?.className ?? "",
        })),
    );

    expect(server?.length).toBeGreaterThanOrEqual(participants.length);
    for (const { slot, face } of server ?? []) {
      expect(slot).toContain("isolate");
      expect(face).toContain("overflow-hidden");
      expect(face).toContain("isolate");
      expect(face).toMatch(/rounded-full/u);
      expect(face).not.toContain("ring-2");
    }

    await handedOver(list);

    for (const image of target.querySelectorAll("[data-face-slot] img")) {
      image.dispatchEvent(new Event("load"));
    }
    flushSync();

    for (const { face } of stackFaces(target)) {
      expect(face).not.toBeNull();
      expect(faceLayers(face as Element)).toBe(1);
    }
    expect(
      target.querySelectorAll("[data-face-slot].face-cut-xs, [data-face-slot].face-cut-sm"),
    ).not.toHaveLength(0);
    expect(hydrationWarnings()).toEqual([]);
  });

  it("shows the workspace tile, never a broken image, when the logo fails before hydration", async () => {
    const { target, list, server } = await hydrateServerHtml(
      hostProps({
        circle: { ...ACTIVE_CIRCLE, hostWorkspaceLogoUrl: "https://cdn.test/missing-logo.png" },
      }),
      (html) =>
        workspaceTiles(html).map((tile) => {
          const image = tile.querySelector("img");

          image?.dispatchEvent(new Event("error"));

          return { alt: image?.getAttribute("alt"), text: tile.textContent?.trim() };
        }),
    );

    expect(server).not.toHaveLength(0);
    for (const tile of server ?? []) expect(tile).toEqual({ alt: "", text: "AC" });

    await handedOver(list);

    expect(workspaceTiles(target)).toHaveLength(server?.length ?? 0);
    for (const tile of workspaceTiles(target)) {
      expect(tile.querySelector("img")).toBeNull();
      expect(tile.textContent?.trim()).toBe("AC");
    }
    expect(hydrationWarnings()).toEqual([]);
  });

  it("paints a valid workspace logo from the server HTML over its tile, then drops the tile", async () => {
    const logo = "https://cdn.test/workspace-logo.png";
    const { target, list, server } = await hydrateServerHtml(
      hostProps({ circle: { ...ACTIVE_CIRCLE, hostWorkspaceLogoUrl: logo } }),
      (html) => workspaceTiles(html).map((tile) => tile.querySelector("img")),
    );

    expect(server).not.toHaveLength(0);
    for (const image of server ?? []) expect(image?.getAttribute("src")).toBe(logo);

    await handedOver(list);

    for (const [index, tile] of workspaceTiles(target).entries()) {
      const image = tile.querySelector("img");

      expect(image).toBe(server?.[index]);
      image?.dispatchEvent(new Event("load"));
    }
    flushSync();

    for (const tile of workspaceTiles(target)) {
      expect(tile.querySelector("img")?.getAttribute("src")).toBe(logo);
      expect(tile.textContent?.trim()).toBe("");
    }
    expect(hydrationWarnings()).toEqual([]);
  });

  it("treats a permalink the browser already scrolled to as landed, highlighted from the server HTML on", async () => {
    const target = { kind: "reply", replyId: "reply_2_a" } as const;
    const { list, scroller, serverRows, server } = await hydrateServerHtml(
      hostProps({ pages: [replyPage(THREAD, { anchorId: target.replyId })], target }),
      (html) => Array.from(html.querySelectorAll("[data-permalink-target]"), (row) => row.id),
    );
    const permalinkRow = serverRows.find((row) => row.id === "reply-reply_2_a");

    expect(server).toEqual(["reply-reply_2_a"]);

    await handedOver(list);
    await vi.waitFor(() => expect(permalinkRow?.hasAttribute("data-permalink-target")).toBe(true));

    expect(list.getAttribute("aria-busy")).toBe("false");
    expect(list.querySelector("[data-viewer-veil]")).toBeNull();
    expect(scroller.scrollTop).toBe(0);
    expect(hydrationWarnings()).toEqual([]);
  });
});
