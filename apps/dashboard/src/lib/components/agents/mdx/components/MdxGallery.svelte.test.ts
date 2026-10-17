import { attachmentThumbUrl } from "@reintersect/tiptap-svelte";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MdxGallery from "./MdxGallery.svelte";

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const galleryToken = (attributes: Record<string, unknown>) => ({
  tokens: [{ type: "mdx", tagName: "Image", attributes }],
});

describe("MdxGallery image sources", () => {
  it("offers transformed thumbnail variants for high-density gallery tiles", () => {
    const asset = { fileUploadId: "galleryimage", title: "screenshot.png" };
    render(MdxGallery, {
      props: {
        props: {},
        token: galleryToken({ assetId: asset.fileUploadId, title: asset.title, alt: "Screenshot" }),
      },
    });

    const image = screen.getByRole("img", { name: "Screenshot" });

    expect(image.getAttribute("src")).toBe(attachmentThumbUrl(asset));
    expect(image.getAttribute("srcset")).toContain("w=2560&f=webp 2560w");
    expect(image.getAttribute("sizes")).toBe("160px");
  });

  it("accounts for panoramic images cropped into the fixed thumbnail box", () => {
    render(MdxGallery, {
      props: {
        props: {},
        token: galleryToken({ assetId: "panorama", width: 3200, height: 400, alt: "Panorama" }),
      },
    });

    const image = screen.getByRole("img", { name: "Panorama" });

    expect(image.getAttribute("sizes")).toBe("896px");
    expect(image.getAttribute("srcset")).toContain("w=2560&f=webp 2560w");
  });

  it("preserves external images without manufacturing attachment variants", () => {
    render(MdxGallery, {
      props: {
        props: {},
        token: galleryToken({ src: "https://external.test/image.png", alt: "External" }),
      },
    });

    const image = screen.getByRole("img", { name: "External" });

    expect(image.getAttribute("src")).toBe("https://external.test/image.png");
    expect(image.hasAttribute("srcset")).toBe(false);
    expect(image.hasAttribute("sizes")).toBe(false);
  });

  it("does not render images without a supported source", () => {
    render(MdxGallery, {
      props: { props: {}, token: galleryToken({ src: "http://external.test/image.png" }) },
    });

    expect(screen.queryByRole("img")).toBeNull();
  });
});
