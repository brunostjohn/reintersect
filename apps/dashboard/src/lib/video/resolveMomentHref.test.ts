import type { RunOptions, Zero } from "@reintersect/database/zero";
import { formatReplyPermalinkHash } from "@reintersect/effect/schema";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { resolveMomentHref } from "./resolveMomentHref.ts";

interface FakeRequest {
  query: { queryName: string };
  args: Record<string, string>;
}

interface FakeRow {
  value: unknown;
  completeOnly?: boolean;
}

const fakeZero = (rows: Record<string, FakeRow>) => {
  const reads: string[] = [];
  const run = (request: FakeRequest, options?: RunOptions) => {
    const key = `${request.query.queryName}:${Object.values(request.args).join(",")}`;
    reads.push(`${key}:${options?.type ?? "cached"}`);
    const row = rows[key];
    const visible = row && (!row.completeOnly || options?.type === "complete");

    return Promise.resolve(visible ? row.value : undefined);
  };

  return { zero: { run } as unknown as Pick<Zero, "run">, reads };
};

const MOMENT = { assetId: "video-1", timeMs: 83_000 };
const CONVERSATION_MOMENT = "/circles/product/conversation/post-1?video=video-1&t=83";

const asset = (uploadLocation: string | null, locationId: string | null) => ({
  "videoAssets.byFileUploadId:video-1": {
    value: { fileUploadId: "video-1", fileUpload: { uploadLocation, locationId } },
  },
});

const POST = {
  "posts.reference:post-1": { value: { id: "post-1", team: { slug: "product" } } },
};

describe("resolveMomentHref", () => {
  it("links a video in a post to the conversation at the moment", async () => {
    const { zero } = fakeZero({ ...asset("Post", "post-1"), ...POST });

    await expect(resolveMomentHref({ zero, moment: MOMENT })).resolves.toEqual(
      Option.some(CONVERSATION_MOMENT),
    );
  });

  it("links a video in a reply with the reply hash", async () => {
    const { zero } = fakeZero({
      ...asset("Comment", "reply-1"),
      "replies.location:reply-1": { value: { id: "reply-1", postId: "post-1", repliesToId: null } },
      ...POST,
    });

    await expect(resolveMomentHref({ zero, moment: MOMENT })).resolves.toEqual(
      Option.some(
        `${CONVERSATION_MOMENT}${formatReplyPermalinkHash({ replyId: "reply-1", parentReplyId: null })}`,
      ),
    );
  });

  it("links a video in a subreply through its parent reply", async () => {
    const { zero } = fakeZero({
      ...asset("Comment", "subreply-1"),
      "replies.location:subreply-1": {
        value: { id: "subreply-1", postId: "post-1", repliesToId: "reply-1" },
      },
      ...POST,
    });

    await expect(resolveMomentHref({ zero, moment: MOMENT })).resolves.toEqual(
      Option.some(
        `${CONVERSATION_MOMENT}${formatReplyPermalinkHash({ replyId: "subreply-1", parentReplyId: "reply-1" })}`,
      ),
    );
  });

  it("links a video attached to an agent conversation to that conversation", async () => {
    const { zero, reads } = fakeZero({
      "videoAssets.byFileUploadId:video-1": {
        value: {
          fileUploadId: "video-1",
          fileUpload: {
            uploadLocation: null,
            locationId: "message-1",
            agentConversationId: "conversation-1",
          },
        },
      },
    });

    await expect(resolveMomentHref({ zero, moment: MOMENT })).resolves.toEqual(
      Option.some("/agents/conversation-1?video=video-1&t=83"),
    );
    expect(reads).toEqual(["videoAssets.byFileUploadId:video-1:cached"]);
  });

  it("finds the agent conversation through the attachment's message", async () => {
    const { zero } = fakeZero({
      ...asset(null, "message-1"),
      "files.byId:video-1": {
        value: {
          id: "video-1",
          agentConversationId: null,
          agentConversationAttachment: {
            userMessage: { conversationId: "conversation-2" },
            assistantMessage: null,
          },
        },
      },
    });

    await expect(resolveMomentHref({ zero, moment: MOMENT })).resolves.toEqual(
      Option.some("/agents/conversation-2?video=video-1&t=83"),
    );
  });

  it("falls back to the complete result when the cache has not synced", async () => {
    const { zero, reads } = fakeZero({
      "videoAssets.byFileUploadId:video-1": {
        value: {
          fileUploadId: "video-1",
          fileUpload: { uploadLocation: "Post", locationId: "post-1" },
        },
        completeOnly: true,
      },
      "posts.reference:post-1": {
        value: { id: "post-1", team: { slug: "product" } },
        completeOnly: true,
      },
    });

    expect(Option.isSome(await resolveMomentHref({ zero, moment: MOMENT }))).toBe(true);
    expect(reads).toEqual([
      "videoAssets.byFileUploadId:video-1:cached",
      "videoAssets.byFileUploadId:video-1:complete",
      "posts.reference:post-1:cached",
      "posts.reference:post-1:complete",
    ]);
  });

  it.each([
    ["a draft", asset("PostDraft", "draft-1")],
    ["a direct message", asset("Message", "message-1")],
    ["an unattached upload", asset(null, null)],
    ["a missing asset", {}],
  ])("is unavailable for %s", async (_label, rows) => {
    const { zero } = fakeZero({ ...rows, ...POST });

    await expect(resolveMomentHref({ zero, moment: MOMENT })).resolves.toEqual(Option.none());
  });

  it("is unavailable when the post is not visible", async () => {
    const { zero } = fakeZero(asset("Post", "post-1"));

    await expect(resolveMomentHref({ zero, moment: MOMENT })).resolves.toEqual(Option.none());
  });
});
