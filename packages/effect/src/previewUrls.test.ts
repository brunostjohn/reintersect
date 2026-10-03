import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  createPreviewHostname,
  isPreviewHostname,
  PREVIEW_GRANT_REFRESH_MS,
  PREVIEW_HOST_HEADER,
  PREVIEW_PATH_MAX_LENGTH,
  PREVIEW_PORT_HEADER,
  PREVIEW_PROTOCOL_HEADER,
  PREVIEW_REAUTHORIZE_MS,
  PREVIEW_SECRET_HEADER,
  PREVIEW_VIEWER_HEADER,
  PreviewPath,
  PreviewPort,
} from "./previewUrls";

describe("preview hostnames", () => {
  const options = {
    port: 5173,
    branch: "reintersect/add new POSTS",
    workspace: "My Workspace",
    shortId: "abc123de",
    root: "previews.reintersect.com",
  };

  it("keeps a readable stable label and strips the branch prefix", () => {
    expect(createPreviewHostname(options)).toBe(
      "5173-add-new-posts-my-workspace-abc123de.previews.reintersect.com",
    );
  });

  it("retains the collision suffix within the DNS label limit", () => {
    const hostname = createPreviewHostname({
      ...options,
      branch: "long-branch".repeat(20),
      workspace: "long-workspace".repeat(20),
    });
    const [label] = hostname.split(".");

    expect(label?.length).toBeLessThanOrEqual(63);
    expect(label).toMatch(/-abc123de$/u);
    expect(createPreviewHostname({ ...options, shortId: "abc123df" })).not.toBe(
      createPreviewHostname(options),
    );
  });

  it("rejects extra DNS labels and suffix lookalikes", () => {
    expect(isPreviewHostname(createPreviewHostname(options), options.root)).toBe(true);
    expect(isPreviewHostname(`evil.${createPreviewHostname(options)}`, options.root)).toBe(false);
    expect(isPreviewHostname(`${createPreviewHostname(options)}.evil.test`, options.root)).toBe(
      false,
    );
    expect(isPreviewHostname(options.root, options.root)).toBe(false);
  });

  it.each([22, 2019, 2375, 2376, 3198, 3199, 0, 65_536, 3000.5])(
    "rejects management or invalid port %s",
    (port) => {
      expect(Schema.is(PreviewPort)(port)).toBe(false);
    },
  );
});

describe("preview paths", () => {
  const accepts = Schema.is(PreviewPath);

  it("accepts a page with a query and a fragment", () => {
    expect(accepts("/")).toBe(true);
    expect(accepts("/checkout?step=2#summary")).toBe(true);
  });

  it("rejects anything that could name another host or has no leading slash", () => {
    expect(accepts("//evil.example")).toBe(false);
    expect(accepts("/\\evil.example")).toBe(false);
    expect(accepts("checkout")).toBe(false);
    expect(accepts("https://evil.example")).toBe(false);
    expect(accepts("")).toBe(false);
  });

  it("caps the length", () => {
    expect(accepts(`/${"a".repeat(PREVIEW_PATH_MAX_LENGTH - 1)}`)).toBe(true);
    expect(accepts(`/${"a".repeat(PREVIEW_PATH_MAX_LENGTH)}`)).toBe(false);
  });
});

describe("preview private contract", () => {
  it.each([
    PREVIEW_SECRET_HEADER,
    PREVIEW_PORT_HEADER,
    PREVIEW_PROTOCOL_HEADER,
    PREVIEW_HOST_HEADER,
    PREVIEW_VIEWER_HEADER,
  ])("keeps %s inside the gateway-stripped header prefix", (header) => {
    expect(header.startsWith("X-Reintersect-Preview-")).toBe(true);
  });

  it("refreshes grants before the reauthorization window closes", () => {
    expect(PREVIEW_GRANT_REFRESH_MS).toBeLessThan(PREVIEW_REAUTHORIZE_MS);
  });
});
