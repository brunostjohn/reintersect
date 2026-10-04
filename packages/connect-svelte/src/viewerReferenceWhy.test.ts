import type { ViewResources } from "./types";
import { describe, expect, it } from "vitest";
import { viewerReferenceContexts } from "./viewerReferenceWhy";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";

const PAGE_REF = "web:https://example.com/release";

const PULL_REQUEST_REF = "github:acme/repo#123";

const RESOURCES: ViewResources = {
  ...EMPTY_VIEWER_RESOURCES,
  references: {
    [PAGE_REF]: {
      provider: "web",
      kind: "page",
      title: "Release notes",
      url: "https://example.com/release",
      identifier: "https://example.com/release",
    },
    [PULL_REQUEST_REF]: {
      provider: "github",
      kind: "pull_request",
      title: "Fix the sweep",
      url: "https://github.com/acme/repo/pull/123",
      identifier: "acme/repo#123",
    },
  },
  referenceWhy: {
    post_1: { [PAGE_REF]: { line: "Explains the upgrade window.", quote: "Reads keep flowing." } },
    reply_1: {
      [PAGE_REF]: { line: "Answers when the rollout starts.", quote: null },
      [PULL_REQUEST_REF]: { line: "Never a web page.", quote: null },
    },
  },
};

describe("viewerReferenceContexts", () => {
  it("hands each message its own line for the same web page", () => {
    expect([...viewerReferenceContexts(RESOURCES).entries()]).toStrictEqual([
      [
        `post_1:${PAGE_REF}`,
        {
          hostKey: "post_1",
          externalRef: PAGE_REF,
          status: "ready",
          line: "Explains the upgrade window.",
          quote: "Reads keep flowing.",
        },
      ],
      [
        `reply_1:${PAGE_REF}`,
        {
          hostKey: "reply_1",
          externalRef: PAGE_REF,
          status: "ready",
          line: "Answers when the rollout starts.",
          quote: null,
        },
      ],
    ]);
  });

  it("hands nothing over when no message carries a line", () => {
    expect(viewerReferenceContexts(EMPTY_VIEWER_RESOURCES).size).toBe(0);
  });
});
