import { flushSync } from "svelte";
import { beforeEach, describe, expect, it } from "vitest";
import { PREVIEW_HISTORY_MAX_TABS, PREVIEW_HISTORY_STORAGE_KEY } from "./previewHistoryStorage";
import { PreviewSession } from "./previewSession.svelte";

const ORIGIN = "https://5173-main-acme-clx123abc456.previews.reintersect.com";

const tab = $state({ id: "tab-1", previewId: "preview-1" as string | null, requested: "/" });

interface Frame {
  readonly element: HTMLIFrameElement;
  readonly detach: () => void;
}

const setup = () => {
  const sessions: PreviewSession[] = [];
  const destroy = $effect.root(() => {
    sessions.push(
      new PreviewSession({
        tabId: () => tab.id,
        previewId: () => tab.previewId,
        requested: () => tab.requested,
        frameOrigin: () => ORIGIN,
      }),
    );
  });
  flushSync();

  const [session] = sessions;
  if (!session) throw new Error("session was not created");

  const attach = (): Frame => {
    const element = document.createElement("iframe");
    document.body.append(element);
    const teardown = session.trackFrame(element);

    return {
      element,
      detach: () => {
        if (typeof teardown === "function") teardown();
        element.remove();
      },
    };
  };

  const report = (
    frame: Frame,
    path: string,
    { navigation = "push", delta }: { navigation?: string; delta?: number } = {},
  ) =>
    session.receive(
      new MessageEvent("message", {
        data: { type: "reintersect:preview-location", path, navigation, delta },
        origin: ORIGIN,
        source: frame.element.contentWindow,
      }),
    );

  return { session, destroy, attach, report };
};

const stored = () => JSON.parse(localStorage.getItem(PREVIEW_HISTORY_STORAGE_KEY) ?? "{}");

beforeEach(() => {
  localStorage.clear();
  Object.assign(tab, { id: "tab-1", previewId: "preview-1", requested: "/" });
});

describe("PreviewSession", () => {
  it("follows the frame without reloading it and loads again only on back, forward or reload", () => {
    const { session, destroy, attach, report } = setup();

    expect(session.loads).toBe(1);

    const frame = attach();
    report(frame, "/login");
    report(frame, "/settings");

    expect(session.location).toBe("/settings");
    expect(session.loads).toBe(1);
    expect(session.canGoBack).toBe(true);

    session.back();

    expect(session.location).toBe("/login");
    expect(session.loads).toBe(2);
    expect(session.canGoBack).toBe(false);
    expect(session.canGoForward).toBe(true);

    session.forward();
    session.reload();

    expect(session.location).toBe("/settings");
    expect(session.loads).toBe(4);
    destroy();
  });

  it("treats the first page a new frame reports as the page it was asked to load", () => {
    const { session, destroy, attach, report } = setup();

    report(attach(), "/login?next=%2F");

    expect(session.location).toBe("/login?next=%2F");
    expect(session.canGoBack).toBe(false);
    destroy();
  });

  it("ignores a frame that has been replaced and keeps the new frame's first report", () => {
    const { session, destroy, attach, report } = setup();
    const old = attach();
    const current = attach();

    report(old, "/stale");
    report(current, "/fresh");

    expect(session.location).toBe("/fresh");
    expect(session.canGoBack).toBe(false);
    destroy();
  });

  it("keeps the page when a frame that went away comes back", () => {
    const { session, destroy, attach, report } = setup();
    const frame = attach();

    report(frame, "/");
    report(frame, "/orders/42");
    frame.detach();
    report(frame, "/late");
    report(attach(), "/orders/42");

    expect(session.location).toBe("/orders/42");
    expect(session.canGoBack).toBe(true);
    destroy();
  });

  it("follows the browser's own back and forward by how far the frame travelled", () => {
    const { session, destroy, attach, report } = setup();
    const frame = attach();

    report(frame, "/");
    report(frame, "/pricing");
    report(frame, "/");
    report(frame, "/pricing", { navigation: "traverse", delta: -1 });
    report(frame, "/", { navigation: "traverse", delta: 1 });

    expect(session.location).toBe("/");
    expect(session.canGoBack).toBe(true);
    expect(session.canGoForward).toBe(false);
    destroy();
  });

  it("returns to the saved page when the tab comes back for the same request", () => {
    const first = setup();
    const frame = first.attach();

    first.report(frame, "/");
    first.report(frame, "/orders/42");
    first.destroy();

    const second = setup();

    expect(second.session.location).toBe("/orders/42");
    expect(second.session.canGoBack).toBe(true);
    second.destroy();
  });

  it("starts over when the saved page belongs to another preview or an older request", () => {
    const first = setup();
    const frame = first.attach();

    first.report(frame, "/");
    first.report(frame, "/orders/42");
    first.destroy();

    tab.requested = "/checkout";
    const moved = setup();

    expect(moved.session.location).toBe("/checkout");
    expect(moved.session.canGoBack).toBe(false);
    moved.destroy();
  });

  it("loads a new request and keeps the way back", () => {
    const { session, destroy, attach, report } = setup();
    const frame = attach();

    report(frame, "/");
    report(frame, "/docs");
    tab.requested = "/checkout";
    flushSync();

    expect(session.location).toBe("/checkout");
    expect(session.loads).toBe(2);
    expect(session.canGoBack).toBe(true);

    tab.previewId = "preview-2";
    flushSync();

    expect(session.location).toBe("/checkout");
    expect(session.canGoBack).toBe(false);

    tab.previewId = null;
    flushSync();

    expect(session.location).toBeUndefined();
    destroy();
  });

  it("goes to a typed address, reloading when it is already shown", () => {
    const { session, destroy } = setup();

    session.go("/");

    expect(session.loads).toBe(2);
    expect(session.canGoBack).toBe(false);

    session.go("/pricing");

    expect(session.location).toBe("/pricing");
    expect(session.loads).toBe(3);
    expect(session.canGoBack).toBe(true);
    destroy();
  });

  it("keeps only the most recently used tabs and survives unreadable storage", () => {
    localStorage.setItem(PREVIEW_HISTORY_STORAGE_KEY, "not json");

    for (const n of Array.from({ length: PREVIEW_HISTORY_MAX_TABS + 3 }, (_, index) => index)) {
      tab.id = `tab-${n}`;
      setup().destroy();
    }

    expect(Object.keys(stored())).toHaveLength(PREVIEW_HISTORY_MAX_TABS);
    expect(stored()["tab-0"]).toBeUndefined();
    expect(stored()[`tab-${PREVIEW_HISTORY_MAX_TABS + 2}`]).toMatchObject({
      previewId: "preview-1",
      entries: ["/"],
    });
  });
});
