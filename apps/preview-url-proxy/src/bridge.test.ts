import { Headers as PlatformHeaders } from "@effect/platform";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { injectsBridge, withBridge } from "#bridge";
import { AUTHORIZATION, call, makeHandler, PUBLIC_URL } from "#fixtures";

const DASHBOARD = "https://app.reintersect.com";
const BRIDGE_TAG = '<script src="/__reintersect/preview-bridge.js" async></script>';
const BRIDGE_URL = `${PUBLIC_URL}/__reintersect/preview-bridge.js`;

interface Entry {
  readonly index: number;
}

interface EntryChange {
  readonly navigationType?: string | null;
  readonly from?: Entry;
}

interface FrameOptions {
  readonly framed?: boolean;
  readonly navigationApi?: boolean;
  readonly activation?: {
    readonly navigationType: string;
    readonly from?: Entry;
    readonly entry?: Entry;
  };
  readonly loadType?: string;
  readonly path?: string;
}

const servedScript = { source: "" };

beforeAll(async () => {
  const handler = makeHandler(vi.fn<typeof fetch>());

  try {
    servedScript.source = await (await call(handler, new Request(BRIDGE_URL))).text();
  } finally {
    await handler.dispose();
  }
});

const runBridge = ({
  framed = true,
  navigationApi = true,
  activation = { navigationType: "push" },
  loadType = "navigate",
  path = "/",
}: FrameOptions = {}) => {
  const posted: Array<{ readonly message: unknown; readonly origin: string }> = [];
  const listeners = new Map<string, (event: EntryChange) => void>();
  const url = new URL(path, PUBLIC_URL);
  const location = { pathname: url.pathname, search: url.search, hash: url.hash };
  const history = {
    length: 1,
    pushState: vi.fn<(...args: unknown[]) => void>(() => {
      history.length += 1;
    }),
    replaceState: vi.fn(),
  };
  const parent = {
    postMessage: (data: unknown, origin: string) =>
      posted.push({ message: JSON.parse(JSON.stringify(data)), origin }),
  };
  const navigation = {
    activation,
    currentEntry: { index: 0 },
    addEventListener: (type: string, listener: (event: EntryChange) => void) =>
      listeners.set(type, listener),
  };
  const window: Record<string, unknown> = { navigation: navigationApi ? navigation : undefined };
  window.parent = framed ? parent : window;

  new Function(
    "window",
    "location",
    "history",
    "performance",
    "addEventListener",
    servedScript.source,
  )(
    window,
    location,
    history,
    { getEntriesByType: () => [{ type: loadType }] },
    (type: string, listener: () => void) => listeners.set(type, listener),
  );

  const visit = (next: string, index = navigation.currentEntry.index) => {
    const nextUrl = new URL(next, PUBLIC_URL);
    location.pathname = nextUrl.pathname;
    location.search = nextUrl.search;
    location.hash = nextUrl.hash;
    navigation.currentEntry = { index };
  };

  return { posted, listeners, history, visit };
};

const message = (path: string, navigation: string, delta?: number) => ({
  type: "reintersect:preview-location",
  path,
  navigation,
  ...(delta === undefined ? {} : { delta }),
});

describe("bridge script", () => {
  it("is served to the dashboard origin without contacting the control service", async () => {
    const transport = vi.fn<typeof fetch>();
    const handler = makeHandler(transport);

    try {
      const result = await call(handler, new Request(BRIDGE_URL));

      expect(result.status).toBe(200);
      expect(result.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
      expect(await result.text()).toContain(JSON.stringify(DASHBOARD));
      expect(transport).not.toHaveBeenCalled();
    } finally {
      await handler.dispose();
    }
  });

  it("reports the loaded page to the dashboard origin only", () => {
    const { posted } = runBridge({ path: "/checkout?step=2#pay" });

    expect(posted).toEqual([
      { message: message("/checkout?step=2#pay", "push"), origin: DASHBOARD },
    ]);
  });

  it("follows same-document navigation and skips a change that keeps the address", () => {
    const { posted, listeners, visit } = runBridge();
    const change = listeners.get("currententrychange");

    visit("/settings", 1);
    change?.({ navigationType: "push", from: { index: 0 } });
    change?.({ navigationType: "replace", from: { index: 1 } });
    visit("/settings?tab=team");
    change?.({ navigationType: null });
    visit("/", 0);
    change?.({ navigationType: "traverse", from: { index: 1 } });

    expect(posted.map((post) => post.message)).toEqual([
      message("/", "push"),
      message("/settings", "push"),
      message("/settings?tab=team", "replace"),
      message("/", "traverse", -1),
    ]);
  });

  it("reports how far a new document travelled through the frame's history", () => {
    const { posted } = runBridge({
      activation: { navigationType: "traverse", from: { index: 3 }, entry: { index: 1 } },
    });

    expect(posted.map((post) => post.message)).toEqual([message("/", "traverse", -2)]);
  });

  it("wraps history methods and listens for traversal without the Navigation API", () => {
    const { posted, listeners, history, visit } = runBridge({
      navigationApi: false,
      loadType: "back_forward",
    });

    visit("/one");
    history.pushState({}, "", "/one");
    visit("/two");
    history.replaceState({}, "", "/two");
    visit("/");
    listeners.get("popstate")?.({});

    expect(posted.map((post) => post.message)).toEqual([
      message("/", "traverse"),
      message("/one", "push"),
      message("/two", "replace"),
      message("/", "traverse"),
    ]);
  });

  it("counts a fragment link as a new page without the Navigation API", () => {
    const { posted, listeners, history, visit } = runBridge({ navigationApi: false });

    visit("/#pricing");
    history.length += 1;
    listeners.get("popstate")?.({});
    listeners.get("hashchange")?.({});
    visit("/");
    listeners.get("popstate")?.({});
    listeners.get("hashchange")?.({});

    expect(posted.map((post) => post.message)).toEqual([
      message("/", "push"),
      message("/#pricing", "push"),
      message("/", "traverse"),
    ]);
  });

  it("stays silent in a top-level tab", () => {
    expect(runBridge({ framed: false }).posted).toEqual([]);
  });
});

describe("bridge injection", () => {
  const injects = (
    request: PlatformHeaders.Input,
    status: number,
    response: PlatformHeaders.Input,
  ) =>
    injectsBridge({
      method: "GET",
      requestHeaders: PlatformHeaders.fromInput(request),
      status,
      responseHeaders: PlatformHeaders.fromInput(response),
    });

  it("targets framed HTML documents only", () => {
    const framed = { "sec-fetch-dest": "iframe" };
    const html = { "content-type": "text/html; charset=utf-8" };

    expect(injects(framed, 200, html)).toBe(true);
    expect(injects(framed, 404, html)).toBe(true);
    expect(injects({ "sec-fetch-dest": "document" }, 200, html)).toBe(false);
    expect(injects({}, 200, html)).toBe(false);
    expect(injects(framed, 200, { "content-type": "application/json" })).toBe(false);
    expect(injects(framed, 302, html)).toBe(false);
    expect(injects(framed, 304, html)).toBe(false);
    expect(injects(framed, 200, { ...html, "content-encoding": "gzip" })).toBe(true);
    expect(injects(framed, 200, { ...html, "content-encoding": "br" })).toBe(true);
    expect(injects(framed, 200, { ...html, "content-encoding": "zstd" })).toBe(false);
    expect(injects(framed, 200, { ...html, "content-encoding": "deflate" })).toBe(false);
    expect(
      injectsBridge({
        method: "HEAD",
        requestHeaders: PlatformHeaders.fromInput(framed),
        status: 200,
        responseHeaders: PlatformHeaders.fromInput(html),
      }),
    ).toBe(false);
  });
});

interface ElementHandlers {
  readonly element: (element: { readonly prepend: (content: string) => void }) => void;
}

interface DocumentHandlers {
  readonly end: (end: { readonly append: (content: string) => void }) => void;
}

class FakeRewriter {
  #element: ElementHandlers | undefined;
  #document: DocumentHandlers | undefined;

  on(_selector: string, handlers: ElementHandlers) {
    this.#element = handlers;

    return this;
  }

  onDocument(handlers: DocumentHandlers) {
    this.#document = handlers;

    return this;
  }

  transform(response: Response) {
    const rewrite = response.text().then((html) => {
      const heads = [...html.matchAll(/<head[^>]*>/giu)].map((head) => {
        const prepended: string[] = [];

        this.#element?.element({ prepend: (content) => prepended.push(content) });

        return { at: head.index + head[0].length, content: prepended.join("") };
      });
      const appended: string[] = [];

      this.#document?.end({ append: (content) => appended.push(content) });

      return `${heads.reduceRight(
        (page, { at, content }) => `${page.slice(0, at)}${content}${page.slice(at)}`,
        html,
      )}${appended.join("")}`;
    });

    return new Response(
      new ReadableStream({
        start: async (controller) => {
          controller.enqueue(new TextEncoder().encode(await rewrite));
          controller.close();
        },
      }),
      response,
    );
  }
}

describe("bridged responses", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("adds the bridge once at the top of the head, or at the end without one", async () => {
    vi.stubGlobal("HTMLRewriter", FakeRewriter);

    expect(
      await withBridge(
        new Response('<html><head lang="en"><title>x</title></head><head></head></html>'),
      ).text(),
    ).toBe(`<html><head lang="en">${BRIDGE_TAG}<title>x</title></head><head></head></html>`);
    expect(await withBridge(new Response("Hello")).text()).toBe(`Hello${BRIDGE_TAG}`);
  });

  it("always fetches a framed document whole and keeps it apart from the top-level copy", async () => {
    vi.stubGlobal("HTMLRewriter", FakeRewriter);
    const page = "<!doctype html><html><head></head><body>app</body></html>";
    const upstream = () =>
      new Response(page, {
        headers: {
          "content-type": "text/html",
          "content-length": String(page.length),
          etag: '"v1"',
          vary: "Accept-Encoding",
        },
      });
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(AUTHORIZATION))
      .mockResolvedValueOnce(upstream())
      .mockResolvedValueOnce(upstream());
    const handler = makeHandler(transport);
    const revalidation = {
      "if-none-match": '"v1"',
      "if-modified-since": "Sat, 24 Oct 2026",
      "accept-encoding": "gzip, deflate, br, zstd",
    };

    try {
      const framed = await call(
        handler,
        new Request(`${PUBLIC_URL}/docs`, {
          headers: { "sec-fetch-dest": "iframe", ...revalidation },
        }),
      );

      expect(await framed.text()).toBe(
        `<!doctype html><html><head>${BRIDGE_TAG}</head><body>app</body></html>`,
      );
      expect(framed.headers.get("content-length")).toBeNull();
      expect(framed.headers.get("vary")).toBe("Accept-Encoding, Origin, Sec-Fetch-Dest");
      expect(new Headers(transport.mock.calls[1][1]?.headers).get("if-none-match")).toBeNull();
      expect(new Headers(transport.mock.calls[1][1]?.headers).get("if-modified-since")).toBeNull();
      expect(new Headers(transport.mock.calls[1][1]?.headers).get("accept-encoding")).toBe(
        "gzip, br",
      );

      const topLevel = await call(
        handler,
        new Request(`${PUBLIC_URL}/docs`, {
          headers: { "sec-fetch-dest": "document", ...revalidation },
        }),
      );

      expect(await topLevel.text()).toBe(page);
      expect(topLevel.headers.get("vary")).toBe("Accept-Encoding, Origin");
      expect(new Headers(transport.mock.calls[2][1]?.headers).get("if-none-match")).toBe('"v1"');
      expect(new Headers(transport.mock.calls[2][1]?.headers).get("accept-encoding")).toBe(
        "gzip, deflate, br, zstd",
      );
    } finally {
      await handler.dispose();
    }
  });
});
