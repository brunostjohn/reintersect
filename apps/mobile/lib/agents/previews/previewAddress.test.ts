/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { previewLabel, resolveAddress } from "./previewAddress";
import { previewLink, previewPageUrl } from "./previewLink";
import { previewPresentation } from "./previewStatus";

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

const DASHBOARD = new URL("https://app.reintersect.com");

const resolve = (input: string, currentPreviewId: string | null = STOREFRONT.id) =>
  resolveAddress({ input, currentPreviewId, previews: [STOREFRONT, DOCS] });

it("keeps the current preview for a path and switches for another preview's address", () => {
  expect(resolve(" settings/profile ")).toEqual({
    type: "preview",
    previewId: STOREFRONT.id,
    path: "/settings/profile",
  });
  expect(resolve(`https://${DOCS.hostname}/guides?page=2`)).toEqual({
    type: "preview",
    previewId: DOCS.id,
    path: "/guides?page=2",
  });
  expect(resolve("localhost:4000/guides")).toEqual({
    type: "preview",
    previewId: DOCS.id,
    path: "/guides",
  });
});

it("sends other web addresses out and refuses the rest", () => {
  expect(resolve("https://example.com/pricing")).toEqual({
    type: "external",
    href: "https://example.com/pricing",
  });
  expect(resolve("javascript://example.com/%0Aalert(1)")).toEqual({ type: "invalid" });
  expect(resolve("localhost:9999")).toEqual({ type: "invalid" });
  expect(resolve("/settings", null)).toEqual({ type: "invalid" });
});

it("opens only hosts under this environment's preview root", () => {
  expect(
    previewPageUrl({ hostname: STOREFRONT.hostname, path: "/cart?x=1", dashboard: DASHBOARD }),
  ).toBe(`https://${STOREFRONT.hostname}/cart?x=1`);
  expect(
    previewPageUrl({ hostname: "evil.example", path: "/", dashboard: DASHBOARD }),
  ).toBeUndefined();
  expect(
    previewPageUrl({ hostname: STOREFRONT.hostname, path: "//evil.example", dashboard: DASHBOARD }),
  ).toBeUndefined();
  expect(
    previewLink("3000-app-team-abc123.staging.previews.corp.reintersect.com", DASHBOARD),
  ).toBeUndefined();
  expect(
    previewLink(
      "3000-app-team-abc123.previews.feature-a1b2c3.reintersect.local",
      new URL("https://dashboard.feature-a1b2c3.reintersect.local:1355"),
    ),
  ).toBe("https://3000-app-team-abc123.previews.feature-a1b2c3.reintersect.local:1355");
});

it("names a preview by its port when it has no name", () => {
  expect(previewLabel({ name: "Storefront", port: 5173 })).toBe("Storefront");
  expect(previewLabel({ name: null, port: 5173 })).toBe("Port 5173");
});

it("calls a preview live only when it is active on a running sandbox", () => {
  expect(
    previewPresentation({
      row: { state: "Active", sandbox: { state: "Running" } },
      loading: false,
    }),
  ).toBe("live");
  expect(
    previewPresentation({
      row: { state: "WaitingForServer", sandbox: { state: "Running" } },
      loading: false,
    }),
  ).toBe("waiting");
  expect(
    previewPresentation({
      row: { state: "Active", sandbox: { state: "Expired" } },
      loading: false,
    }),
  ).toBe("idle");
  expect(previewPresentation({ row: undefined, loading: false })).toBe("unavailable");
  expect(previewPresentation({ row: undefined, loading: true })).toBe("link");
});
