import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APOLLO_IMAGE_ORIGIN,
  isApolloImageRequest,
  isAttachmentImageRequest,
  isBackendAssetImageRequest,
  isCacheablePresign,
  isCacheableRuntimeImageResponse,
  isGeneratedBannerRequest,
  isToolkitLogoRequest,
  resolveServiceWorkerApiOrigin,
  runtimeImageResponsePlugin,
  toAssetPresignUrl,
  toolkitLogoResponsePlugin,
} from "$lib/pwa/runtimeImageCache";

const imageRequest = { destination: "image" } as const;
const fetchRequest = { destination: "" } as const;
const STACK_SLUG = "feature-work-a1b2c3";
const location = {
  hostname: `dashboard.${STACK_SLUG}.reintersect.local`,
  origin: `https://dashboard.${STACK_SLUG}.reintersect.local:1355`,
  port: "1355",
  protocol: "https:",
};

describe("runtime image cache routing", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("matches only image requests on the exact Apollo origin", () => {
    expect(
      isApolloImageRequest({
        request: imageRequest,
        url: new URL(`${APOLLO_IMAGE_ORIGIN}/profile-key`),
      }),
    ).toBe(true);
    expect(
      isApolloImageRequest({
        request: fetchRequest,
        url: new URL(`${APOLLO_IMAGE_ORIGIN}/profile-key`),
      }),
    ).toBe(false);
    expect(
      isApolloImageRequest({
        request: imageRequest,
        url: new URL(`https://evil.example/${APOLLO_IMAGE_ORIGIN}/profile-key`),
      }),
    ).toBe(false);
  });

  it("matches an Apollo variant key", () => {
    expect(
      isApolloImageRequest({
        request: imageRequest,
        url: new URL(`${APOLLO_IMAGE_ORIGIN}/userProfiles/u1/x.png__v/w128.webp`),
      }),
    ).toBe(true);
  });
});

describe("backend asset routing", () => {
  const apiOrigin = "http://localhost:3007";

  it.each([
    ["/asset/image/upload-1/name.png?w=912&f=avif", true],
    ["/asset/banner/team-1/banner/key", false],
    ["/link/image/page-1/cover", false],
    ["/link/favicon/icon-1/icon", false],
  ])("isolates attachment cache routing for %s", (path, attachment) => {
    const options = { request: imageRequest, url: new URL(`${apiOrigin}${path}`), apiOrigin };

    expect(isBackendAssetImageRequest(options)).toBe(true);
    expect(isAttachmentImageRequest(options)).toBe(attachment);
    expect(isAttachmentImageRequest({ ...options, request: fetchRequest })).toBe(false);
    expect(isAttachmentImageRequest({ ...options, apiOrigin: "https://other.example" })).toBe(
      false,
    );
  });

  it("keeps member banners out of the account-independent service worker cache", () => {
    const options = {
      request: imageRequest,
      url: new URL(`${apiOrigin}/asset/member-banner/member-1/profile-banner/key?w=1024&f=webp`),
      apiOrigin,
    };

    expect(isBackendAssetImageRequest(options)).toBe(false);
    expect(isAttachmentImageRequest(options)).toBe(false);
  });

  it("matches only image requests for /asset/image/ and /asset/banner/ paths on the API origin", () => {
    expect(
      isBackendAssetImageRequest({
        request: imageRequest,
        url: new URL(`${apiOrigin}/asset/banner/team-1/banner/key`),
        apiOrigin,
      }),
    ).toBe(true);
    expect(
      isBackendAssetImageRequest({
        request: imageRequest,
        url: new URL(`${apiOrigin}/asset/image/upload-1/name.png`),
        apiOrigin,
      }),
    ).toBe(true);
    expect(
      isBackendAssetImageRequest({
        request: fetchRequest,
        url: new URL(`${apiOrigin}/asset/banner/key`),
        apiOrigin,
      }),
    ).toBe(false);
    expect(
      isBackendAssetImageRequest({
        request: imageRequest,
        url: new URL(`${APOLLO_IMAGE_ORIGIN}/asset/banner/key`),
        apiOrigin,
      }),
    ).toBe(false);
    expect(
      isBackendAssetImageRequest({
        request: imageRequest,
        url: new URL(`${apiOrigin}/rpc/push`),
        apiOrigin,
      }),
    ).toBe(false);
  });

  it.each(["/link/image/page-1/cover", "/link/favicon/icon-1/icon"])(
    "matches link images at %s",
    (path) => {
      expect(
        isBackendAssetImageRequest({
          request: imageRequest,
          url: new URL(`${apiOrigin}${path}?w=768&f=webp`),
          apiOrigin,
        }),
      ).toBe(true);
    },
  );

  it.each([
    "/asset/thumb/upload-1/token",
    "/link/thumb/page-1/token",
    "/asset/file/upload-1/name.pdf",
    "/asset/imagery/upload-1",
  ])("leaves %s to the browser", (path) => {
    expect(
      isBackendAssetImageRequest({
        request: imageRequest,
        url: new URL(`${apiOrigin}${path}`),
        apiOrigin,
      }),
    ).toBe(false);
  });

  it("matches variant requests on the image and banner routes", () => {
    expect(
      isBackendAssetImageRequest({
        request: imageRequest,
        url: new URL(`${apiOrigin}/asset/image/upload-1?w=320&f=webp`),
        apiOrigin,
      }),
    ).toBe(true);
    expect(
      isBackendAssetImageRequest({
        request: imageRequest,
        url: new URL(`${apiOrigin}/asset/banner/team-1/banner/key?w=1024&f=avif`),
        apiOrigin,
      }),
    ).toBe(true);
  });

  it("asks the backend for the presigned URL as JSON", () => {
    expect(toAssetPresignUrl(`${apiOrigin}/asset/banner/team-1/banner/key`)).toBe(
      `${apiOrigin}/asset/banner/team-1/banner/key?redirect=false`,
    );
  });

  it("keeps the variant width and format on the presign request", () => {
    const presign = new URL(toAssetPresignUrl(`${apiOrigin}/asset/image/upload-1?w=320&f=webp`));

    expect(presign.pathname).toBe("/asset/image/upload-1");
    expect(presign.searchParams.get("w")).toBe("320");
    expect(presign.searchParams.get("f")).toBe("webp");
    expect(presign.searchParams.get("redirect")).toBe("false");
  });

  it.each([
    [{ pending: true }, false],
    [{ pending: false }, true],
    [{}, true],
  ] as const)("treats presign %o as cacheable: %s", (presign, expected) => {
    expect(isCacheablePresign(presign)).toBe(expected);
  });
});

describe("toolkit logo routing", () => {
  const apiOrigin = "http://localhost:3007";

  it("matches only image requests for /toolkit-logo/ paths on the API origin", () => {
    expect(
      isToolkitLogoRequest({
        request: imageRequest,
        url: new URL(`${apiOrigin}/toolkit-logo/gmail`),
        apiOrigin,
      }),
    ).toBe(true);
    expect(
      isToolkitLogoRequest({
        request: fetchRequest,
        url: new URL(`${apiOrigin}/toolkit-logo/gmail`),
        apiOrigin,
      }),
    ).toBe(false);
    expect(
      isToolkitLogoRequest({
        request: imageRequest,
        url: new URL("https://logos.composio.dev/toolkit-logo/gmail"),
        apiOrigin,
      }),
    ).toBe(false);
    expect(
      isToolkitLogoRequest({
        request: imageRequest,
        url: new URL(`${apiOrigin}/asset/image/upload-1/name.png`),
        apiOrigin,
      }),
    ).toBe(false);
  });

  it("refetches logos in cors mode without revalidating past the browser cache", async () => {
    const request = new Request(`${apiOrigin}/toolkit-logo/gmail`, { mode: "no-cors" });

    const rewritten = await toolkitLogoResponsePlugin.requestWillFetch({ request });

    expect(rewritten.url).toBe(`${apiOrigin}/toolkit-logo/gmail`);
    expect(rewritten.mode).toBe("cors");
    expect(rewritten.cache).toBe("default");
  });

  it("stores only real 200s, never the proxy's upstream failure", async () => {
    const upstreamUnavailable = { status: 502, type: "cors" } as Response;
    const logo = { status: 200, type: "cors" } as Response;

    await expect(
      toolkitLogoResponsePlugin.cacheWillUpdate({ response: upstreamUnavailable }),
    ).resolves.toBeNull();
    await expect(toolkitLogoResponsePlugin.cacheWillUpdate({ response: logo })).resolves.toBe(logo);
  });
});

describe("same-origin API proxy image routing", () => {
  it.each([
    ["/asset/image/upload-1/name.png", isBackendAssetImageRequest],
    ["/toolkit-logo/gmail", isToolkitLogoRequest],
  ] as const)("matches %s only beneath the configured API path", (path, matches) => {
    const apiOrigin = `${location.origin}/__api`;

    expect(matches({ request: imageRequest, url: new URL(`${apiOrigin}${path}`), apiOrigin })).toBe(
      true,
    );
    expect(
      matches({
        request: imageRequest,
        url: new URL(`${apiOrigin}${path}`),
        apiOrigin: `${apiOrigin}/`,
      }),
    ).toBe(true);
    expect(
      matches({ request: imageRequest, url: new URL(`${location.origin}${path}`), apiOrigin }),
    ).toBe(false);
    expect(
      matches({
        request: imageRequest,
        url: new URL(`${location.origin}/__api-other${path}`),
        apiOrigin,
      }),
    ).toBe(false);
    expect(matches({ request: fetchRequest, url: new URL(`${apiOrigin}${path}`), apiOrigin })).toBe(
      false,
    );
    expect(
      matches({
        request: imageRequest,
        url: new URL(`https://other.example/__api${path}`),
        apiOrigin,
      }),
    ).toBe(false);
  });
});

describe("service-worker API origin", () => {
  it("uses the API base URL in each supported runtime topology", () => {
    expect(
      resolveServiceWorkerApiOrigin({
        deploymentEnvironment: "undeployed",
        isPlaywright: true,
        location: {
          hostname: "localhost",
          origin: "http://localhost:5177",
          port: "5177",
          protocol: "http:",
        },
      }),
    ).toBe("http://localhost:3007");
    expect(
      resolveServiceWorkerApiOrigin({
        deploymentEnvironment: "undeployed",
        isPlaywright: false,
        location,
      }),
    ).toBe(`${location.origin}/__api`);
    expect(
      resolveServiceWorkerApiOrigin({
        deploymentEnvironment: "production",
        isPlaywright: false,
        location: {
          hostname: "app.reintersect.com",
          origin: "https://app.reintersect.com",
          port: "",
          protocol: "https:",
        },
      }),
    ).toBe("https://api.reintersect.com");
  });
});

describe("runtime image response cacheability", () => {
  it.each([
    [{ status: 200, type: "basic" }, true],
    [{ status: 200, type: "cors" }, true],
    [{ status: 0, type: "opaque" }, false],
    [{ status: 302, type: "basic" }, false],
    [{ status: 0, type: "opaqueredirect" }, false],
    [{ status: 0, type: "error" }, false],
  ] as const)("evaluates %o as %s", (response, expected) => {
    expect(isCacheableRuntimeImageResponse(response)).toBe(expected);
  });

  it("refetches images in cors mode, revalidating past the browser cache", async () => {
    const request = new Request(`${APOLLO_IMAGE_ORIGIN}/profile-key`, { mode: "no-cors" });

    const rewritten = await runtimeImageResponsePlugin.requestWillFetch({ request });

    expect(rewritten.url).toBe(`${APOLLO_IMAGE_ORIGIN}/profile-key`);
    expect(rewritten.mode).toBe("cors");
    expect(rewritten.cache).toBe("no-cache");
  });

  it("keeps a followed final response cacheable", async () => {
    const response = {
      redirected: true,
      status: 200,
      type: "cors",
    } as Response;

    await expect(runtimeImageResponsePlugin.cacheWillUpdate({ response })).resolves.toBe(response);
  });
});

it("caches generated banners only for image requests to the exact public origin", () => {
  const url = new URL("https://avatar.vercel.sh/circle");
  expect(isGeneratedBannerRequest({ request: imageRequest, url })).toBe(true);
  expect(isGeneratedBannerRequest({ request: fetchRequest, url })).toBe(false);
  expect(
    isGeneratedBannerRequest({
      request: imageRequest,
      url: new URL("https://other.example/circle"),
    }),
  ).toBe(false);
});
