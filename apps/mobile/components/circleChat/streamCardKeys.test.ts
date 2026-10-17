/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { streamConversationIds, streamRelatedIds } from "./streamCardKeys";

const message = (postId: string | null, relatedPostId?: string | null) => ({
  message: {
    postId,
    proactive: relatedPostId === undefined ? undefined : { relatedPostId },
  },
});

describe("stream lookup keys", () => {
  it("lists each filed conversation and each related conversation once", () => {
    const rows = [
      message("post-1", "post-9"),
      message("post-1", null),
      message("post-2"),
      message(null),
      {},
    ];

    expect(streamConversationIds(rows)).toEqual(["post-1", "post-2"]);
    expect(streamRelatedIds(rows)).toEqual(["post-9"]);
  });
});
