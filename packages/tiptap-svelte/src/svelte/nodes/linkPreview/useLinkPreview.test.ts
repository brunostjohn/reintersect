// @vitest-environment jsdom

import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ConnectorReferenceStatus } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LinkPreviewHarness from "./LinkPreviewHarness.test.svelte";

const statuses = await vi.hoisted(async () => {
  const { SvelteMap } = await import("svelte/reactivity");

  return new SvelteMap<string, ConnectorReferenceStatus>();
});

const uiStubs = vi.hoisted(() => {
  const create = () => ({ useIsPhone: () => ({ current: false }) });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});

vi.mock("#svelte/nodes/externalReference/useConnectorReference.svelte.ts", () => ({
  useConnectorReference: (attrs: () => ExternalReferenceAttrs) => ({
    get status() {
      return statuses.get(attrs().url) ?? "loading";
    },
  }),
}));

const mounted: Array<ReturnType<typeof mount>> = [];

beforeEach(() => {
  vi.useFakeTimers();
  mounted.push(mount(LinkPreviewHarness, { target: document.body }));
  flushSync();
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  statuses.clear();
  vi.useRealTimers();
});

const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

const isOpen = () => byTestId("root")?.dataset.open === "true";

interface PointerOptions {
  readonly relatedTarget?: EventTarget | null;
  readonly x?: number;
  readonly y?: number;
}

const pointer = (
  type: string,
  pointerType: string,
  { relatedTarget = null, x = 10, y = 10 }: PointerOptions = {},
) => {
  const event = new MouseEvent(type, { bubbles: true, relatedTarget, clientX: x, clientY: y });
  Object.defineProperty(event, "pointerType", { value: pointerType });

  return event;
};

const advance = (ms: number) => {
  vi.advanceTimersByTime(ms);
  flushSync();
};

const hover = (id: string, pointerType = "mouse") => {
  byTestId(id)?.dispatchEvent(pointer("pointerover", pointerType));
  byTestId(id)?.dispatchEvent(pointer("pointermove", pointerType, { x: 12, y: 12 }));
  flushSync();
};

const rest = (id: string) => {
  byTestId(id)?.dispatchEvent(pointer("pointerover", "mouse"));
  byTestId(id)?.dispatchEvent(pointer("pointermove", "mouse"));
  flushSync();
};

const leave = (id: string, to: EventTarget | null = document.body) => {
  byTestId(id)?.dispatchEvent(pointer("pointerout", "mouse", { relatedTarget: to }));
  flushSync();
};

describe("useLinkPreview", () => {
  it("starts intent before the preview delay and releases it on pointer exit", () => {
    hover("plain");
    expect(byTestId("root")?.dataset.intent).toBe("true");
    expect(isOpen()).toBe(false);
    leave("plain");
    expect(byTestId("root")?.dataset.intent).toBe("false");
  });

  it("warms on a touch press without opening a preview", () => {
    byTestId("internal")?.dispatchEvent(pointer("pointerdown", "touch"));
    flushSync();
    expect(byTestId("root")?.dataset.intent).toBe("true");
    expect(isOpen()).toBe(false);
    byTestId("internal")?.dispatchEvent(pointer("pointercancel", "touch"));
    flushSync();
    expect(byTestId("root")?.dataset.intent).toBe("false");
  });

  it("never opens while the record is not ready", () => {
    statuses.set("https://example.com/ready", "placeholder");
    hover("plain");
    advance(2000);
    expect(isOpen()).toBe(false);

    statuses.set("https://example.com/ready", "error");
    advance(0);
    expect(isOpen()).toBe(false);

    statuses.set("https://example.com/ready", "missing");
    advance(0);
    expect(isOpen()).toBe(false);
  });

  it("opens 700 ms after hover when the record is ready", () => {
    statuses.set("https://example.com/ready", "ready");
    hover("plain");
    advance(699);
    expect(isOpen()).toBe(false);

    advance(1);
    expect(isOpen()).toBe(true);
  });

  it("does not restart the delay when the pointer moves inside the link", () => {
    statuses.set("https://example.com/ready", "ready");
    hover("plain");
    advance(400);
    leave("plain", byTestId("inner"));
    hover("inner");
    advance(300);

    expect(isOpen()).toBe(true);
  });

  it("opens once the record becomes ready while the link is still hovered", () => {
    hover("plain");
    advance(1500);
    expect(isOpen()).toBe(false);

    statuses.set("https://example.com/ready", "ready");
    flushSync();
    expect(isOpen()).toBe(true);
  });

  it("stays closed when the record arrives after the pointer left", () => {
    hover("plain");
    advance(1000);
    leave("plain");
    statuses.set("https://example.com/ready", "ready");
    advance(1000);

    expect(isOpen()).toBe(false);
  });

  it("closes 120 ms after the pointer leaves", () => {
    statuses.set("https://example.com/ready", "ready");
    hover("plain");
    advance(700);
    leave("plain");
    advance(119);
    expect(isOpen()).toBe(true);

    advance(1);
    expect(isOpen()).toBe(false);
  });

  it("stays closed when the link appears under a resting pointer", () => {
    statuses.set("https://example.com/ready", "ready");
    rest("plain");
    advance(1500);

    expect(isOpen()).toBe(false);
  });

  it("stays closed when the link leaves the document before the delay ends", () => {
    statuses.set("https://example.com/ready", "ready");
    hover("plain");
    advance(400);
    byTestId("plain")?.remove();
    advance(400);

    expect(isOpen()).toBe(false);
  });

  it("ignores touch pointers", () => {
    statuses.set("https://example.com/ready", "ready");
    hover("plain", "touch");
    advance(2000);

    expect(isOpen()).toBe(false);
    expect(byTestId("root")?.dataset.url).toBeUndefined();
  });

  it.each(["chip", "block", "mention", "citation", "notiptap", "mailto"])(
    "ignores the %s anchor",
    (id) => {
      statuses.set(byTestId(id)?.getAttribute("href") ?? "", "ready");
      hover(id);
      advance(2000);

      expect(isOpen()).toBe(false);
      expect(byTestId("root")?.dataset.url).toBeUndefined();
    },
  );

  it("opens on focus once the record is ready", () => {
    statuses.set("https://example.com/ready", "ready");
    byTestId("plain")?.focus();
    flushSync();

    expect(isOpen()).toBe(true);
  });

  it("closes when focus leaves the link", () => {
    statuses.set("https://example.com/ready", "ready");
    byTestId("plain")?.focus();
    flushSync();
    byTestId("other")?.focus();
    flushSync();

    expect(isOpen()).toBe(false);
  });

  it("marks the open link with data-reference-link and clears it on close", () => {
    statuses.set("https://example.com/ready", "ready");
    hover("plain");
    expect(byTestId("plain")?.hasAttribute("data-reference-link")).toBe(false);

    advance(700);
    expect(byTestId("plain")?.hasAttribute("data-reference-link")).toBe(true);

    leave("plain");
    advance(120);
    expect(byTestId("plain")?.hasAttribute("data-reference-link")).toBe(false);
  });

  it("moves to another link and closes the first card", () => {
    statuses.set("https://example.com/ready", "ready");
    hover("plain");
    advance(700);
    leave("plain", byTestId("other"));
    hover("other");

    expect(isOpen()).toBe(false);
    expect(byTestId("root")?.dataset.url).toBe("https://example.com/other");
    expect(byTestId("plain")?.hasAttribute("data-reference-link")).toBe(false);
  });
});
