import { describe, expect, it } from "@effect/vitest";
import { DateTime } from "effect";
import { EMPTY_STORY_RESOURCES } from "#publicLinks/snapshot/storyMedia";
import { fileOwnerWhere, storyFileOwners } from "./storyFileOwners";

const AT = DateTime.unsafeMake(Date.UTC(2026, 9, 20, 9));

const AUTHOR = {
  id: "actor-ada",
  name: "Ada",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Reintersect",
  peerKind: null,
} as const;

const FILE = {
  kind: "file",
  name: "brief.pdf",
  mimeType: "application/pdf",
  size: 10,
  url: "/public-links/t/files/f",
} as const;

describe("storyFileOwners", () => {
  it("remembers where each shown file came from and skips files the story no longer shows", () => {
    const owners = storyFileOwners({
      blocks: [
        {
          _tag: "prose",
          id: "body",
          region: "body",
          machine: false,
          content: { type: "doc", content: [{ type: "image", attrs: { id: "file-body" } }] },
        },
        {
          _tag: "messageRun",
          id: "run",
          region: "body",
          circle: null,
          messages: [
            {
              id: "message-1",
              author: AUTHOR,
              createdAt: AT,
              content: { type: "doc", content: [] },
              fileIds: ["file-message", "file-hidden"],
            },
          ],
        },
        {
          _tag: "agentRun",
          id: "agent",
          region: "body",
          title: "Research",
          agent: { name: "Reintersect", seed: "chat-1", harness: null },
          turns: [
            {
              _tag: "user",
              id: "event-1",
              createdAt: AT,
              author: AUTHOR,
              content: { type: "doc", content: [] },
              fileIds: ["file-chat"],
            },
          ],
        },
      ],
      resources: {
        ...EMPTY_STORY_RESOURCES,
        files: { "file-body": FILE, "file-message": FILE, "file-chat": FILE },
      },
    });

    expect(owners).toStrictEqual({
      "file-body": [{ _tag: "body" }],
      "file-message": [{ _tag: "message", id: "message-1" }],
      "file-chat": [{ _tag: "agentChat", id: "chat-1" }],
    });
  });

  it("serves a run's file only while it's still attached to its visible message", () => {
    expect(fileOwnerWhere({ _tag: "message", id: "message-1" })).toMatchObject({
      commentId: "message-1",
      comment: { internal: false },
    });
    expect(fileOwnerWhere({ _tag: "body" })).toStrictEqual({
      uploadLocation: null,
      commentId: null,
      agentConversationId: null,
    });
  });
});
