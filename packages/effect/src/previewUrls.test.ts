import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { createPreviewHostname, isPreviewHostname, PreviewPort } from "./previewUrls";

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

  it.each([22, 2019, 2375, 2376, 3199, 0, 65_536, 3000.5])(
    "rejects management or invalid port %s",
    (port) => {
      expect(Schema.is(PreviewPort)(port)).toBe(false);
    },
  );
});
