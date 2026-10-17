import { describe, expect, it } from "@effect/vitest";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect } from "effect";
import {
  toReintersectAuthor,
  toReintersectConversationSummary,
  toReintersectReply,
} from "#public/dto";

describe("public document responses", () => {
  it.effect("normalizes verbatim emoji in stored reply documents", () =>
    Effect.gen(function* () {
      const createdAt = new Date("2026-07-20T12:00:00.000Z");
      const updatedAt = new Date("2026-07-20T12:01:00.000Z");
      const reply = yield* toReintersectReply({
        author: {
          id: "member-id",
          kind: "member",
          displayName: null,
          avatarUrl: null,
          externalWorkspaceName: null,
          member: {
            id: "member-id",
            userId: "user-id",
            organizationId: "organization-id",
            user: {
              firstName: "Ada",
              lastName: "Lovelace",
              name: "Ada Lovelace",
              image: null,
              imageTransformedAt: null,
            },
          },
          appStream: null,
          sourcePeer: null,
          appInstall: null,
        },
        authorId: "member-id",
        content: {
          content: [
            {
              content: [{ text: "Shipped 😂", type: "text" }],
              type: "paragraph",
            },
          ],
          type: "doc",
        },
        createdAt,
        id: "reply-id",
        postId: "conversation-id",
        repliesToId: null,
        updatedAt,
      });

      expect(reply.author).toEqual({
        id: "member-id",
        kind: "member",
        displayName: "Ada Lovelace",
        avatarUrl: null,
        appStream: null,
      });
      expect(reply.content).toEqual({
        content: [
          {
            content: [
              { text: "Shipped ", type: "text" },
              { attrs: { name: "joy" }, type: "emoji" },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("describes app authors with their stream and persona avatar", () =>
    Effect.gen(function* () {
      const author = yield* toReintersectAuthor({
        id: "actor-id",
        kind: "app",
        displayName: "Deploy bot",
        avatarUrl: "https://example.com/bot.png",
        externalWorkspaceName: null,
        member: null,
        appStream: {
          id: "stream-id",
          name: "GitHub",
          avatarKey: null,
          avatarTransformedAt: null,
          avatarUrl: null,
          avatarToolkitSlug: "github",
        },
        sourcePeer: null,
        appInstall: null,
      });

      expect(author).toEqual({
        id: "actor-id",
        kind: "app",
        displayName: "Deploy bot",
        avatarUrl: "https://example.com/bot.png",
        appStream: { id: "stream-id", name: "GitHub" },
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("describes agent replies and returns their mentions and blocks verbatim", () =>
    Effect.gen(function* () {
      const createdAt = new Date("2026-09-27T12:00:00.000Z");
      const content = {
        content: [
          {
            content: [
              {
                attrs: {
                  contextLabel: null,
                  emoji: null,
                  id: CIRCLE_AGENT_ACTOR_ID,
                  itemType: "reintersect",
                  text: CIRCLE_AGENT_DISPLAY_NAME,
                },
                type: "mention",
              },
              { text: " started a run", type: "text" },
            ],
            type: "paragraph",
          },
          { attrs: { id: "agent-conversation-id", kind: "run" }, type: "agentBlock" },
        ],
        type: "doc",
      };
      const reply = yield* toReintersectReply({
        author: {
          id: CIRCLE_AGENT_ACTOR_ID,
          kind: "agent",
          displayName: null,
          avatarUrl: null,
          externalWorkspaceName: null,
          member: null,
          appStream: null,
          sourcePeer: null,
          appInstall: null,
        },
        authorId: CIRCLE_AGENT_ACTOR_ID,
        content,
        createdAt,
        id: "reply-id",
        postId: "conversation-id",
        repliesToId: null,
        updatedAt: createdAt,
      });

      expect(reply.author).toEqual({
        id: CIRCLE_AGENT_ACTOR_ID,
        kind: "agent",
        displayName: CIRCLE_AGENT_DISPLAY_NAME,
        avatarUrl: null,
        appStream: null,
      });
      expect(reply.content).toEqual(content);
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("returns a decision block in a stored reply", () =>
    Effect.gen(function* () {
      const createdAt = new Date("2026-09-27T12:00:00.000Z");
      const content = {
        content: [{ attrs: { id: "decision-run-id", kind: "decision" }, type: "agentBlock" }],
        type: "doc",
      };
      const reply = yield* toReintersectReply({
        author: {
          id: CIRCLE_AGENT_ACTOR_ID,
          kind: "agent",
          displayName: null,
          avatarUrl: null,
          externalWorkspaceName: null,
          member: null,
          appStream: null,
          sourcePeer: null,
          appInstall: null,
        },
        authorId: CIRCLE_AGENT_ACTOR_ID,
        content,
        createdAt,
        id: "reply-id",
        postId: "conversation-id",
        repliesToId: null,
        updatedAt: createdAt,
      });

      expect(reply.content).toEqual(content);
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("names the workspace an external author wrote from", () =>
    Effect.gen(function* () {
      const author = yield* toReintersectAuthor({
        id: "actor-id",
        kind: "external",
        displayName: "Aaron Boodman",
        avatarUrl: null,
        externalWorkspaceName: "Rocicorp",
        member: null,
        appStream: null,
        sourcePeer: {
          id: "peer-id",
          kind: "slack",
          displayName: "Rocicorp Slack",
          avatarUrl: null,
        },
        appInstall: null,
      });

      expect(author).toEqual({
        id: "actor-id",
        kind: "external",
        displayName: "Aaron Boodman",
        avatarUrl: null,
        appStream: null,
        workspaceName: "Rocicorp",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("titles a conversation derived from chat with its machine title", () =>
    Effect.gen(function* () {
      const createdAt = new Date("2026-10-12T09:00:00.000Z");
      const row = {
        author: {
          id: CIRCLE_AGENT_ACTOR_ID,
          kind: "agent" as const,
          displayName: null,
          avatarUrl: null,
          externalWorkspaceName: null,
          member: null,
          appStream: null,
          sourcePeer: null,
          appInstall: null,
        },
        legacyCommentCount: 0,
        legacyEventCount: 0,
        legacyAppEventCount: 0,
        lastAppActivityAt: null,
        counts: {
          commentCount: 3,
          eventCount: 3,
          appEventCount: 0,
          lastAppEventAt: null,
          updatedAt: createdAt,
        },
        content: { content: [{ type: "paragraph" }], type: "doc" },
        createdAt,
        id: "conversation-derived",
        teamId: "circle-id",
        title: { content: [{ type: "paragraph" }], type: "doc" },
        aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am",
        updatedAt: createdAt,
      };

      const derived = yield* toReintersectConversationSummary(row);
      const written = yield* toReintersectConversationSummary({
        ...row,
        title: {
          content: [{ content: [{ text: "Planning", type: "text" }], type: "paragraph" }],
          type: "doc",
        },
      });

      expect(derived.title).toEqual({
        content: [
          {
            content: [{ text: "Weekly planning call moved to Tuesday at 10am", type: "text" }],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
      expect(written.title).toEqual({
        content: [{ content: [{ text: "Planning", type: "text" }], type: "paragraph" }],
        type: "doc",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("reads the reply count and latest activity from the counts row", () =>
    Effect.gen(function* () {
      const createdAt = new Date("2026-10-12T09:00:00.000Z");
      const repliedAt = new Date("2026-10-12T09:30:00.000Z");
      const row = {
        author: {
          id: CIRCLE_AGENT_ACTOR_ID,
          kind: "agent" as const,
          displayName: null,
          avatarUrl: null,
          externalWorkspaceName: null,
          member: null,
          appStream: null,
          sourcePeer: null,
          appInstall: null,
        },
        legacyCommentCount: 7,
        legacyEventCount: 7,
        legacyAppEventCount: 0,
        lastAppActivityAt: null,
        counts: {
          commentCount: 2,
          eventCount: 2,
          appEventCount: 0,
          lastAppEventAt: null,
          updatedAt: repliedAt,
        },
        content: { content: [{ type: "paragraph" }], type: "doc" },
        createdAt,
        id: "conversation-counted",
        teamId: "circle-id",
        title: {
          content: [{ content: [{ text: "Planning", type: "text" }], type: "paragraph" }],
          type: "doc",
        },
        aiGeneratedTitle: null,
        updatedAt: createdAt,
      };

      const counted = yield* toReintersectConversationSummary(row);
      const legacy = yield* toReintersectConversationSummary({ ...row, counts: null });

      expect(counted).toMatchObject({ replyCount: 2, updatedAt: repliedAt });
      expect(legacy).toMatchObject({ replyCount: 7, updatedAt: createdAt });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("names an installed app author without a stream", () =>
    Effect.gen(function* () {
      const author = yield* toReintersectAuthor({
        id: "actor-install",
        kind: "app",
        displayName: "Old name",
        avatarUrl: null,
        externalWorkspaceName: null,
        member: null,
        appStream: null,
        sourcePeer: null,
        appInstall: {
          app: { id: "app-1", name: "Acme Deploys", slug: "acme-deploys", iconAssetId: null },
        },
      });

      expect(author).toEqual({
        id: "actor-install",
        kind: "app",
        displayName: "Acme Deploys",
        avatarUrl: null,
        appStream: null,
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );
});
