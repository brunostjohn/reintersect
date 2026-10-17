import type { AppAvatar } from "$lib/identity/actorIdentity";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { APOLLO_IMAGE_ORIGIN } from "$lib/pwa/runtimeImageCache";
import AppStreamAvatar from "./AppStreamAvatar.svelte";

const AVATAR = {
  kind: "image",
  url: `${APOLLO_IMAGE_ORIGIN}/streams/deploys.png`,
  imageTransformedAt: 1_760_000_000_000,
} satisfies AppAvatar;

const SRCSET = buildAvatarSrcset({
  image: AVATAR.url,
  imageTransformedAt: AVATAR.imageTransformedAt,
});

afterEach(cleanup);

describe("AppStreamAvatar", () => {
  it("uses generated variants and the requested rendered size", () => {
    const { container } = render(AppStreamAvatar, { avatar: AVATAR, sizes: "28px" });
    const image = container.querySelector("img");

    expect(SRCSET).toBeDefined();
    expect(image?.getAttribute("srcset")).toBe(SRCSET);
    expect(image?.getAttribute("src")).toBe(SRCSET?.split(" ")[0]);
    expect(image?.getAttribute("sizes")).toBe("28px");
  });

  it.each([null, undefined])("keeps an unready image raw (%s)", (imageTransformedAt) => {
    const { container } = render(AppStreamAvatar, { avatar: { ...AVATAR, imageTransformedAt } });
    const image = container.querySelector("img");

    expect(image?.getAttribute("src")).toBe(AVATAR.url);
    expect(image?.hasAttribute("srcset")).toBe(false);
  });

  it.each([
    "https://example.com/stream.png",
    "blob:local-preview",
    "data:image/png;base64,preview",
  ])("keeps remote and local preview images raw (%s)", (url) => {
    const { container } = render(AppStreamAvatar, { avatar: { ...AVATAR, url } });
    const image = container.querySelector("img");

    expect(image?.getAttribute("src")).toBe(url);
    expect(image?.hasAttribute("srcset")).toBe(false);
  });

  it("retries the original after a variant error before showing the glyph", async () => {
    const { container } = render(AppStreamAvatar, { avatar: AVATAR, sizes: "16px" });
    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    if (image === null) throw new Error("Expected app-stream image");

    await fireEvent.error(image);

    expect(image.getAttribute("src")).toBe(AVATAR.url);
    expect(image.hasAttribute("srcset")).toBe(false);
    expect(image.getAttribute("sizes")).toBe("16px");

    await fireEvent.error(image);

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("allows a replacement image to use variants after the previous image failed", async () => {
    const { container, rerender } = render(AppStreamAvatar, { avatar: AVATAR });
    const image = container.querySelector("img");
    if (image === null) throw new Error("Expected app-stream image");

    await fireEvent.error(image);
    await fireEvent.error(image);
    const avatar = { ...AVATAR, url: `${APOLLO_IMAGE_ORIGIN}/streams/replacement.png` };
    await rerender({ avatar });

    expect(container.querySelector("img")?.getAttribute("srcset")).toBe(
      buildAvatarSrcset({ image: avatar.url, imageTransformedAt: avatar.imageTransformedAt }),
    );
  });

  it("does not refetch an already-loaded original when readiness arrives", async () => {
    const { container, rerender } = render(AppStreamAvatar, {
      avatar: { ...AVATAR, imageTransformedAt: null },
    });
    const image = container.querySelector("img");
    if (image === null) throw new Error("Expected app-stream image");

    await fireEvent.load(image);
    await rerender({ avatar: AVATAR });

    expect(image.getAttribute("src")).toBe(AVATAR.url);
    expect(image.hasAttribute("srcset")).toBe(false);
  });

  it.each(["load", "error"])("ignores a late %s event after teardown", async (event) => {
    const { container, unmount } = render(AppStreamAvatar, { avatar: AVATAR });
    const image = container.querySelector("img");
    if (image === null) throw new Error("Expected app-stream image");

    unmount();
    await fireEvent(image, new Event(event));

    expect(container.querySelector("img")).toBeNull();
  });
});
