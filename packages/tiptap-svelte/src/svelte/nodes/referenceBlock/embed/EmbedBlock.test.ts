// @vitest-environment jsdom

import type { WebReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectorRecordOf } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import BlockHarness from "#svelte/nodes/referenceBlock/BlockHarness.test.svelte";
import {
  EMBED_APPLE_MUSIC_ALBUM,
  EMBED_INSTAGRAM_POST,
  EMBED_SPOTIFY_TRACK,
  EMBED_X_POST,
  EMBED_YOUTUBE,
} from "#svelte/nodes/referenceBlock/embed/embedStoryFixtures.ts";

vi.mock("#svelte/editor/extensions.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getSvelteExtensions: () => [StarterKit] };
});
vi.mock("@reintersect/ui", async () => {
  const { blockUiStub } = await import("#svelte/nodes/referenceBlock/__test__/blockUiStub.ts");

  return blockUiStub();
});
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const mounted: Array<ReturnType<typeof mount>> = [];

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  document.documentElement.classList.remove("dark");
  vi.unstubAllGlobals();
});

const adapterOf = (onReferenceEmbedPlayed = vi.fn()): ExternalReferenceAdapter => ({
  resolve: () => new Promise(() => undefined),
  requestRefresh: () => Promise.resolve(),
  settingsHref: () => undefined,
  accountSettingsHref: () => undefined,
  scopeKey: () => "embed-block-test",
  onReferenceEmbedPlayed,
});

interface RenderOptions {
  readonly details: WebReferenceDetails;
  readonly variant: "interactive" | "static";
  readonly adapter?: ExternalReferenceAdapter;
}

const render = ({ details, variant, adapter }: RenderOptions) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(BlockHarness, {
      target,
      props: {
        attrs: { provider: "web", identifier: details.url, url: details.url, title: null },
        orgId: `embed-org-${crypto.randomUUID()}`,
        row: connectorRecordOf(details),
        variant,
        adapter,
      },
    }),
  );
  flushSync();

  return target;
};

describe("EmbedBlock", () => {
  it.each([
    ["a video", EMBED_YOUTUBE],
    ["an audio player", EMBED_SPOTIFY_TRACK],
    ["a social post", EMBED_X_POST],
  ])("renders %s statically without an iframe or observers", (_case, details) => {
    const observe = vi.fn();

    class IntersectionObserverStub {
      observe = observe;
      disconnect() {}
    }

    vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);

    const target = render({ details, variant: "static" });

    expect(target.querySelector("[data-embed]")).not.toBeNull();
    expect(target.querySelector("iframe")).toBeNull();
    expect(target.querySelector("button")).toBeNull();
    expect(observe).not.toHaveBeenCalled();
  });

  it("keeps the video frame identical across the static and interactive variants", () => {
    const frameOf = (variant: "interactive" | "static") =>
      render({ details: EMBED_YOUTUBE, variant }).querySelector<HTMLElement>("[data-embed]");
    const staticFrame = frameOf("static");
    const interactiveFrame = frameOf("interactive");

    expect(staticFrame?.className).toBe(interactiveFrame?.className);
    expect(staticFrame?.getAttribute("style")).toBe(interactiveFrame?.getAttribute("style"));
    expect(staticFrame?.querySelector("[data-embed-play]")?.tagName).toBe("SPAN");
    expect(interactiveFrame?.querySelector("[data-embed-play]")?.tagName).toBe("BUTTON");
  });

  it("plays the video in place and reports the play", () => {
    const played = vi.fn();
    const target = render({
      details: EMBED_YOUTUBE,
      variant: "interactive",
      adapter: adapterOf(played),
    });
    const play = target.querySelector<HTMLButtonElement>("button[data-embed-play]");

    expect(play?.getAttribute("aria-label")).toBe(`Play ${EMBED_YOUTUBE.title}`);
    expect(target.querySelector("iframe")).toBeNull();

    play?.click();
    flushSync();

    const iframe = target.querySelector("iframe");

    expect(played).toHaveBeenCalledExactlyOnceWith({ embed: "youtube" });
    expect(iframe?.getAttribute("src")).toContain(
      "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ",
    );
    expect(iframe?.getAttribute("src")).toContain("autoplay=1");
    expect(iframe?.getAttribute("title")).toBe("YouTube player");
    expect(iframe?.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    expect(iframe?.getAttribute("allow")).toContain("autoplay");
    expect(iframe?.getAttribute("sandbox")?.split(" ")).toEqual(
      expect.arrayContaining(["allow-scripts", "allow-same-origin", "allow-presentation"]),
    );
    expect(play?.getAttribute("aria-busy")).toBe("true");
  });

  it("mounts the audio player lazily at its fixed height", () => {
    const target = render({ details: EMBED_SPOTIFY_TRACK, variant: "interactive" });
    const iframe = target.querySelector("iframe");

    expect(iframe?.getAttribute("title")).toBe("Spotify player");
    expect(iframe?.getAttribute("loading")).toBe("lazy");
    expect(iframe?.parentElement?.style.height).toBe("152px");
    expect(iframe?.classList.contains("rounded-xl")).toBe(true);
    expect(iframe?.style.colorScheme).toBe("normal");
  });

  it.each([
    ["Apple Music", EMBED_APPLE_MUSIC_ALBUM],
    ["X", EMBED_X_POST],
  ])(
    "themes the %s player from the app and remounts it when the theme flips",
    async (_provider, details) => {
      document.documentElement.classList.add("dark");

      const target = render({ details, variant: "interactive" });
      const dark = target.querySelector("iframe");

      expect(dark?.getAttribute("src")).toContain("theme=dark");
      expect(dark?.style.colorScheme).toBe("normal");
      expect(dark?.classList.contains("rounded-xl")).toBe(true);

      document.documentElement.classList.remove("dark");
      await Promise.resolve();
      flushSync();

      const light = target.querySelector("iframe");

      expect(light?.getAttribute("src")).toContain("theme=light");
      expect(light).not.toBe(dark);
    },
  );

  it("keeps Instagram as its white card whatever the app theme", async () => {
    document.documentElement.classList.add("dark");

    const target = render({ details: EMBED_INSTAGRAM_POST, variant: "interactive" });
    const iframe = target.querySelector("iframe");

    expect(iframe?.getAttribute("src")).not.toContain("theme=");
    expect(iframe?.style.colorScheme).toBe("normal");
    expect(iframe?.classList.contains("bg-white")).toBe(true);
    expect(iframe?.classList.contains("rounded-xl")).toBe(true);

    document.documentElement.classList.remove("dark");
    await Promise.resolve();
    flushSync();

    expect(target.querySelector("iframe")).toBe(iframe);
  });

  it("sizes a social post from the provider's measure", () => {
    const target = render({ details: EMBED_X_POST, variant: "interactive" });
    const iframe = target.querySelector("iframe");
    const box = iframe?.parentElement;

    expect(box?.style.height).toBe("418px");

    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://platform.twitter.com",
        source: iframe?.contentWindow ?? null,
        data: {
          "twttr.embed": { method: "twttr.private.resize", params: [{ height: 612 }] },
        },
      }),
    );
    flushSync();

    expect(box?.style.height).toBe("610px");
    expect(iframe?.style.height).toBe("612px");
  });
});
