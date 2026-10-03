import { describe, expect, it } from "vitest";
import { previewFrameUrl, previewLabel, previewTabTitle, resolveAddress } from "./previewAddress";

const STOREFRONT = {
  id: "preview-storefront",
  hostname: "5173-main-acme-clx123abc456.previews.reintersect.com",
  port: 5173,
};

const DOCS = {
  id: "preview-docs",
  hostname: "4000-main-acme-clx123abc456.previews.reintersect.com",
  port: 4000,
};

const PREVIEWS = [STOREFRONT, DOCS];

const DASHBOARD = new URL("https://app.reintersect.com/agents/conversation-1");

const resolve = (input: string, currentPreviewId: string | null = STOREFRONT.id) =>
  resolveAddress({ input, currentPreviewId, previews: PREVIEWS });

describe("resolveAddress", () => {
  it("keeps the current preview for a path, with or without the leading slash", () => {
    expect(resolve("/settings?tab=billing#invoices")).toStrictEqual({
      type: "preview",
      previewId: STOREFRONT.id,
      path: "/settings?tab=billing#invoices",
    });
    expect(resolve("  settings/profile ")).toStrictEqual({
      type: "preview",
      previewId: STOREFRONT.id,
      path: "/settings/profile",
    });
    expect(resolve("")).toStrictEqual({ type: "preview", previewId: STOREFRONT.id, path: "/" });
  });

  it("switches preview for another preview's address or its localhost port", () => {
    expect(resolve(`https://${DOCS.hostname}/guides?page=2`)).toStrictEqual({
      type: "preview",
      previewId: DOCS.id,
      path: "/guides?page=2",
    });
    expect(resolve(`${DOCS.hostname}/guides`)).toStrictEqual({
      type: "preview",
      previewId: DOCS.id,
      path: "/guides",
    });
    expect(resolve("localhost:4000/guides")).toStrictEqual({
      type: "preview",
      previewId: DOCS.id,
      path: "/guides",
    });
    expect(resolve("http://127.0.0.1:5173")).toStrictEqual({
      type: "preview",
      previewId: STOREFRONT.id,
      path: "/",
    });
  });

  it("sends every other web address out of the tab", () => {
    expect(resolve("https://example.com/pricing")).toStrictEqual({
      type: "external",
      href: "https://example.com/pricing",
    });
    expect(resolve("//example.com/pricing")).toStrictEqual({
      type: "external",
      href: "https://example.com/pricing",
    });
  });

  it("refuses addresses that are not web pages or have no preview to open in", () => {
    expect(resolve("javascript://example.com/%0Aalert(1)")).toStrictEqual({ type: "invalid" });
    expect(resolve("localhost:9999")).toStrictEqual({ type: "invalid" });
    expect(resolve("/settings", null)).toStrictEqual({ type: "invalid" });
    expect(resolve(`/${"a".repeat(2048)}`)).toStrictEqual({ type: "invalid" });
  });
});

describe("previewFrameUrl", () => {
  it("frames a preview host under the dashboard's own preview root", () => {
    expect(
      previewFrameUrl({ hostname: STOREFRONT.hostname, path: "/cart?x=1", dashboard: DASHBOARD }),
    ).toBe(`https://${STOREFRONT.hostname}/cart?x=1`);
  });

  it("refuses hosts outside the preview root and paths that could change the host", () => {
    expect(
      previewFrameUrl({ hostname: "evil.example", path: "/", dashboard: DASHBOARD }),
    ).toBeUndefined();
    expect(
      previewFrameUrl({
        hostname: STOREFRONT.hostname,
        path: "//evil.example",
        dashboard: DASHBOARD,
      }),
    ).toBeUndefined();
    expect(
      previewFrameUrl({ hostname: STOREFRONT.hostname, path: "cart", dashboard: DASHBOARD }),
    ).toBeUndefined();
  });
});

describe("preview labels", () => {
  it("falls back to the port when a preview has no name", () => {
    expect(previewLabel({ name: "Storefront", port: 5173 })).toBe("Storefront");
    expect(previewLabel({ name: null, port: 5173 })).toBe("Port 5173");
  });

  it("clamps a long name to the tab title limit", () => {
    expect(
      previewTabTitle({ name: "Storefront ".repeat(12), port: 5173 }).length,
    ).toBeLessThanOrEqual(60);
  });
});
