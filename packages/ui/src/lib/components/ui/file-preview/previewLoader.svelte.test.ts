import type { FilePreviewError } from "./errors.ts";
import type { PreviewLoaderOptions } from "./previewLoader.svelte.ts";
import { Deferred, Effect } from "effect";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilePreviewDecodeError } from "./errors.ts";
import { PreviewLoader } from "./previewLoader.svelte.ts";

const capture = vi.fn();

const visibility: { set?: (visible: boolean) => void } = {};

vi.mock("./analytics.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./analytics.ts")>()),
  getFilePreviewAnalytics: () => capture,
}));

vi.mock("./viewport.ts", () => ({
  inViewport: (onChange: (visible: boolean) => void) => {
    visibility.set = onChange;
    return () => undefined;
  },
}));

const mountLoader = (overrides: Partial<PreviewLoaderOptions<string>> = {}) => {
  const holder: { loader?: PreviewLoader<string> } = {};
  const cleanup = $effect.root(() => {
    holder.loader = new PreviewLoader<string>({
      key: `text:https://api.test/${crypto.randomUUID()}`,
      kind: "text",
      size: () => 10,
      maxAutoBytes: 100,
      live: () => true,
      source: "read_only",
      peek: () => undefined,
      load: () => Effect.succeed("contents"),
      ...overrides,
    });
  });
  flushSync();

  const { loader } = holder;
  if (!loader) throw new Error("Expected a preview loader");

  return { cleanup, loader };
};

const setVisible = (visible: boolean) => {
  visibility.set?.(visible);
  flushSync();
};

const settle = async () => {
  await Effect.runPromise(Effect.sleep("1 millis"));
  flushSync();
};

afterEach(() => {
  capture.mockReset();
});

describe("PreviewLoader", () => {
  it("loads once visible and reports the automatic open", async () => {
    const gate = Effect.runSync(Deferred.make<void>());
    const { cleanup, loader } = mountLoader({
      load: () => Deferred.await(gate).pipe(Effect.as("contents")),
    });

    expect(loader.state).toEqual({ status: "idle" });

    setVisible(true);

    expect(loader.state).toEqual({ status: "loading", trigger: "auto" });

    Effect.runSync(Deferred.succeed(gate, undefined));
    await settle();

    expect(loader.state).toEqual({ status: "ready", value: "contents", trigger: "auto" });
    expect(capture).toHaveBeenCalledExactlyOnceWith({
      event: "file_preview_opened",
      properties: { kind: "text", source: "read_only", trigger: "auto" },
    });
    cleanup();
  });

  it("starts ready from a cached value", () => {
    const { cleanup, loader } = mountLoader({ peek: () => "cached" });

    expect(loader.state).toEqual({ status: "ready", value: "cached", trigger: "auto" });
    cleanup();
  });

  it("waits for a click when the file is above the automatic limit", async () => {
    const load = vi.fn(() => Effect.succeed("large"));
    const { cleanup, loader } = mountLoader({ size: () => 500, load });

    setVisible(true);

    expect(loader.state).toEqual({ status: "too-large", size: 500 });
    expect(load).not.toHaveBeenCalled();

    loader.request("click");
    flushSync();
    await settle();

    expect(loader.state).toEqual({ status: "ready", value: "large", trigger: "click" });
    expect(capture).toHaveBeenCalledExactlyOnceWith({
      event: "file_preview_opened",
      properties: { kind: "text", source: "read_only", trigger: "click" },
    });
    cleanup();
  });

  it("does not load while the surface is not live", () => {
    const load = vi.fn(() => Effect.succeed("contents"));
    const { cleanup, loader } = mountLoader({ live: () => false, load });

    setVisible(true);

    expect(loader.state).toEqual({ status: "idle" });
    expect(load).not.toHaveBeenCalled();
    cleanup();
  });

  it("interrupts an automatic load when the card leaves the viewport", async () => {
    const interrupted = vi.fn();
    const { cleanup, loader } = mountLoader({
      load: () => Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted))),
    });

    setVisible(true);
    setVisible(false);
    await settle();

    expect(interrupted).toHaveBeenCalledOnce();
    expect(loader.state).toEqual({ status: "idle" });
    cleanup();
  });

  it("reports a failed load", async () => {
    const { cleanup, loader } = mountLoader({
      kind: "pdf",
      load: () => Effect.fail<FilePreviewError>(new FilePreviewDecodeError()),
    });

    setVisible(true);
    await settle();

    expect(loader.state).toEqual({ status: "failed", reason: "decode" });
    expect(capture).toHaveBeenCalledExactlyOnceWith({
      event: "file_preview_failed",
      properties: { kind: "pdf", source: "read_only", reason: "decode" },
    });
    cleanup();
  });

  it("reports the open once per key across remounts", async () => {
    const key = "text:https://api.test/remounted";
    const first = mountLoader({ key });
    setVisible(true);
    await settle();
    first.cleanup();

    const second = mountLoader({ key });
    setVisible(true);
    await settle();

    expect(second.loader.state.status).toBe("ready");
    expect(capture).toHaveBeenCalledOnce();
    second.cleanup();
  });

  it("reports an already painted preview as opened on first view, not on mount", () => {
    const { cleanup, loader } = mountLoader({
      peek: () => "contents",
      openedOnView: () => true,
    });

    expect(loader.state.status).toBe("ready");
    expect(capture).not.toHaveBeenCalled();

    setVisible(true);
    setVisible(false);
    setVisible(true);

    expect(capture).toHaveBeenCalledExactlyOnceWith({
      event: "file_preview_opened",
      properties: { kind: "text", source: "read_only", trigger: "auto" },
    });
    cleanup();
  });

  it("does not report a painted preview on a surface that is not live", () => {
    const { cleanup } = mountLoader({
      live: () => false,
      peek: () => "contents",
      openedOnView: () => true,
    });

    setVisible(true);

    expect(capture).not.toHaveBeenCalled();
    cleanup();
  });

  it("reports the preview open once even when the full load lands later", async () => {
    const { cleanup, loader } = mountLoader({ openedOnView: () => true });

    setVisible(true);
    await settle();

    expect(loader.state.status).toBe("ready");
    expect(capture).toHaveBeenCalledOnce();
    cleanup();
  });
});
