import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FacehashAvatar from "./FacehashAvatar.svelte";
import FacehashAvatarServerFaces from "./FacehashAvatarServerFaces.test.svelte";

interface MountOptions {
  readonly imageUrl: string;
  readonly srcset?: string;
  readonly sizes?: string;
}

const preloads: PreloadImage[] = [];

class PreloadImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src = "";

  constructor() {
    preloads.push(this);
  }
}

const mount = (options: MountOptions) =>
  render(FacehashAvatar, { id: "person-ada", name: "Ada Lovelace", ...options });

const imageOf = (container: HTMLElement) => container.querySelector("img");

const facehashOf = (container: HTMLElement) => container.querySelector("[data-facehash]");

const avatarImageOf = (container: HTMLElement) => container.querySelector("[data-avatar-image]");

const settle = async () => {
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await tick();
};

const finishPreload = async () => {
  preloads.at(-1)?.onload?.();
  await settle();
};

const failImage = async (container: HTMLElement) => {
  imageOf(container)?.dispatchEvent(new Event("error"));
  await settle();
};

const seedLoadedUrl = async (imageUrl: string) => {
  mount({ imageUrl });
  await settle();
  await finishPreload();
  cleanup();
};

beforeEach(() => {
  preloads.length = 0;
  vi.stubGlobal("Image", PreloadImage);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FacehashAvatar", () => {
  it.each(["load", "error"])("ignores image %s after the avatar is unmounted", async (event) => {
    const imageUrl = `https://cdn.test/detached-${event}.png`;
    await seedLoadedUrl(imageUrl);
    const readImageUrl = vi.fn(() => imageUrl);
    const { container, unmount } = render(FacehashAvatar, {
      id: "detached-avatar",
      name: "Ada Lovelace",
      get imageUrl() {
        return readImageUrl();
      },
    });
    await settle();
    const image = imageOf(container);

    expect(image).not.toBeNull();
    unmount();
    readImageUrl.mockClear();
    image?.dispatchEvent(new Event(event));
    await settle();

    expect(readImageUrl).not.toHaveBeenCalled();
  });

  it.each([
    { event: "load", serverFaces: false },
    { event: "error", serverFaces: false },
    { event: "load", serverFaces: true },
    { event: "error", serverFaces: true },
  ])(
    "does not read parent props on $event (serverFaces: $serverFaces)",
    async ({ event, serverFaces }) => {
      const imageUrl = `https://cdn.test/inactive-${event}-${serverFaces}.png`;
      if (!serverFaces) await seedLoadedUrl(imageUrl);
      const readImageUrl = vi.fn(() => imageUrl);
      const props = {
        id: "inactive-avatar",
        name: "Ada Lovelace",
        get imageUrl() {
          return readImageUrl();
        },
      };
      const { container } = serverFaces
        ? render(FacehashAvatarServerFaces, props)
        : render(FacehashAvatar, props);
      await settle();
      const image = imageOf(container);

      expect(image).not.toBeNull();
      readImageUrl.mockClear();
      image?.dispatchEvent(new Event(event));

      expect(readImageUrl).not.toHaveBeenCalled();
    },
  );

  it("forwards srcset and sizes and probes with the smallest variant instead of the original", async () => {
    const imageUrl = "https://cdn.test/forward.png";
    const srcset = "https://cdn.test/forward-48.webp 48w, https://cdn.test/forward-96.webp 96w";
    const { container } = mount({ imageUrl, srcset, sizes: "96px" });
    await settle();

    const image = imageOf(container);

    expect(image?.getAttribute("src")).toBe("https://cdn.test/forward-48.webp");
    expect(image?.getAttribute("srcset")).toBe(srcset);
    expect(image?.getAttribute("sizes")).toBe("96px");
  });

  it("probes with a first candidate whose url contains commas", async () => {
    const small = "data:image/svg+xml;utf8,%3Csvg%2F%3E";
    const srcset = `${small} 48w, data:image/svg+xml;utf8,%3Csvg%20%2F%3E 96w`;
    const { container } = mount({ imageUrl: "https://cdn.test/comma.png", srcset });
    await settle();

    expect(imageOf(container)?.getAttribute("src")).toBe(small);
  });

  it("leaves the image bare and ignores its error when no srcset is given", async () => {
    const imageUrl = "https://cdn.test/bare.png";
    const { container } = mount({ imageUrl });
    await settle();

    const image = imageOf(container);

    expect(image?.hasAttribute("srcset")).toBe(false);
    expect(image?.hasAttribute("sizes")).toBe(false);

    await failImage(container);

    expect(imageOf(container)?.getAttribute("src")).toBe(imageUrl);
    expect(facehashOf(container)).toBeNull();
  });

  it("drops a missing variant and retries the bare url without showing the face", async () => {
    const imageUrl = "https://cdn.test/variant-miss.png";
    const srcset = "https://cdn.test/variant-miss-96.webp 96w";
    const { container } = mount({ imageUrl, srcset, sizes: "96px" });
    await settle();

    expect(imageOf(container)?.getAttribute("srcset")).toBe(srcset);

    await failImage(container);

    const retried = imageOf(container);

    expect(retried?.hasAttribute("srcset")).toBe(false);
    expect(retried?.getAttribute("src")).toBe(imageUrl);
    expect(facehashOf(container)).toBeNull();
  });

  it("shows the face once the retried bare url fails too", async () => {
    const imageUrl = "https://cdn.test/both-fail.png";
    const { container } = mount({ imageUrl, srcset: "https://cdn.test/both-fail-96.webp 96w" });
    await settle();

    await failImage(container);

    expect(facehashOf(container)).toBeNull();

    await failImage(container);

    expect(facehashOf(container)).not.toBeNull();

    cleanup();
    const remounted = mount({ imageUrl });
    await settle();

    expect(imageOf(remounted.container)).toBeNull();
    expect(facehashOf(remounted.container)).not.toBeNull();
  });

  it("freezes the srcset once the image has loaded and releases it for a new url", async () => {
    const imageUrl = "https://cdn.test/freeze.png";
    const loadedSrcset = "https://cdn.test/freeze-96.webp 96w";
    const laterSrcset = "https://cdn.test/freeze-192.webp 192w";
    const { container, rerender } = mount({ imageUrl, srcset: loadedSrcset });
    await settle();
    await finishPreload();

    expect(imageOf(container)?.getAttribute("srcset")).toBe(loadedSrcset);

    await rerender({ srcset: laterSrcset });
    await settle();

    expect(avatarImageOf(container)).toBeNull();
    expect(imageOf(container)?.getAttribute("srcset")).toBe(loadedSrcset);

    await rerender({ imageUrl: "https://cdn.test/freeze-other.png" });
    await settle();

    expect(imageOf(container)?.getAttribute("srcset")).toBe(laterSrcset);
  });

  it("applies the srcset to a known-loaded image without the bits-ui remount", async () => {
    const imageUrl = "https://cdn.test/known-loaded.png";
    const srcset = "https://cdn.test/known-loaded-96.webp 96w";
    await seedLoadedUrl(imageUrl);

    const { container } = mount({ imageUrl, srcset, sizes: "96px" });
    await settle();

    const image = imageOf(container);

    expect(avatarImageOf(container)).toBeNull();
    expect(image?.getAttribute("srcset")).toBe(srcset);
    expect(image?.getAttribute("sizes")).toBe("96px");
  });

  it("paints a known-loaded image in a plain root without mounting the bits-ui avatar", async () => {
    const imageUrl = "https://cdn.test/known-loaded-plain.png";
    await seedLoadedUrl(imageUrl);
    preloads.length = 0;

    const { container } = mount({ imageUrl });
    await settle();

    const root = container.querySelector("[data-avatar-root]");

    expect(root?.hasAttribute("id")).toBe(false);
    expect(root?.getAttribute("data-status")).toBe("loading");
    expect(imageOf(container)?.getAttribute("src")).toBe(imageUrl);
    expect(preloads).toHaveLength(0);
  });

  it("retries a known-loaded image in place when its variant is missing", async () => {
    const imageUrl = "https://cdn.test/known-loaded-miss.png";
    await seedLoadedUrl(imageUrl);

    const { container } = mount({
      imageUrl,
      srcset: "https://cdn.test/known-loaded-miss-96.webp 96w",
    });
    await settle();
    await failImage(container);

    const retried = imageOf(container);

    expect(avatarImageOf(container)).toBeNull();
    expect(retried?.hasAttribute("srcset")).toBe(false);
    expect(retried?.getAttribute("src")).toBe(imageUrl);
    expect(facehashOf(container)).toBeNull();
  });

  it("draws a server-final host's image at once over its face, then drops the face once it loads", async () => {
    const imageUrl = "https://cdn.test/server-final.png";
    const { container } = render(FacehashAvatarServerFaces, { imageUrl });
    await settle();

    const image = imageOf(container);

    expect(avatarImageOf(container)).toBeNull();
    expect(image?.getAttribute("src")).toBe(imageUrl);
    expect(image?.getAttribute("alt")).toBe("");
    expect(image?.style.display).toBe("");
    expect(facehashOf(container)).not.toBeNull();
    expect(container.querySelector("[role='img']")?.getAttribute("aria-label")).toBe(
      "Ada Lovelace",
    );

    image?.dispatchEvent(new Event("load"));
    await settle();

    expect(imageOf(container)).toBe(image);
    expect(facehashOf(container)).toBeNull();
  });

  it("removes a server-final host's failed image and leaves the face", async () => {
    const { container } = render(FacehashAvatarServerFaces, {
      imageUrl: "https://cdn.test/server-final-miss.png",
    });
    await settle();
    await failImage(container);

    expect(imageOf(container)).toBeNull();
    expect(avatarImageOf(container)).toBeNull();
    expect(facehashOf(container)).not.toBeNull();
  });

  it("keeps the bits-ui probe without a server-final host", async () => {
    const { container } = mount({ imageUrl: "https://cdn.test/client-only.png" });
    await settle();

    expect(avatarImageOf(container)).not.toBeNull();
  });
});
