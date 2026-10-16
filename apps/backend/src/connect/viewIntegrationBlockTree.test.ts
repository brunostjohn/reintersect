import { makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "vitest";
import { viewBlockTree } from "./viewIntegrationBlockFixtures";
import { hostTallyInputs, integrationBlockIdsOf, isHostedBy } from "./viewIntegrationBlockTree";

describe("block tree helpers", () => {
  it("lists host-tallied inputs that are not anonymous", () => {
    expect(hostTallyInputs(viewBlockTree("asset_chart"))).toStrictEqual(["vote"]);
  });

  it("finds the blocks a document places", () => {
    const node = makeIntegrationBlockNode({
      blockId: "block_1",
      appId: "app_1",
      blockType: "go-no-go",
      title: "Go or no go",
      summary: "Ship web?",
    });

    expect(
      integrationBlockIdsOf({
        type: "doc",
        content: [node, { type: "integrationBlock", attrs: { blockId: "broken" } }],
      }),
    ).toStrictEqual(["block_1"]);
  });

  it("matches a block to the post or reply that holds it", () => {
    expect(isHostedBy({ postId: "post_1", commentId: null }, "post_1")).toBe(true);
    expect(isHostedBy({ postId: "post_1", commentId: "reply_1" }, "reply_1")).toBe(true);
    expect(isHostedBy({ postId: "post_1", commentId: "reply_1" }, "post_1")).toBe(false);
  });
});
