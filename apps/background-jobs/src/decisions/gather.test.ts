import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { gatherDecisionConversation } from "#decisions/gather";

const document = (content: JSONContent[]): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

describe("decision conversation gathering", () => {
  it.effect("resolves organization members including deactivated members", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "member-in-organization",
          deactivated: true,
          user: { name: "Canonical Name", email: "canonical@example.com" },
        },
      ]),
    );
    const layer = Layer.succeed(PrismaService, { member: { findMany } } as never);
    const post = {
      id: "post-1",
      team: { orgId: "organization-1" },
      author: {
        id: "author-1",
        user: { name: "Post Author", email: "author@example.com" },
      },
      createdAt: new Date("2026-08-14T17:00:00.000Z"),
      title: document([
        {
          type: "mention",
          attrs: {
            id: "member-in-organization",
            itemType: "person",
            text: "Spoofed Name",
          },
        },
        { type: "text", text: " and " },
        {
          type: "mention",
          attrs: {
            id: "member-outside-organization",
            itemType: "person",
            text: "Outside Member",
          },
        },
      ]),
      content: document([{ type: "text", text: "Decision discussion" }]),
    } as never;

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post,
        comments: [],
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: Option.none(),
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(findMany).toHaveBeenCalledWith({
        where: {
          id: {
            in: ["member-in-organization", "member-outside-organization"],
          },
          organizationId: "organization-1",
        },
        include: { user: true },
      });
      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
        {
          memberId: "member-in-organization",
          displayName: "Canonical Name",
          firstName: "Canonical Name",
        },
      ]);
      expect(JSON.stringify(conversation)).not.toContain("member-outside-organization");
      expect(JSON.stringify(conversation)).not.toContain("Spoofed Name");
    }).pipe(Effect.provide(layer));
  });

  const resolutionPost = {
    id: "post-1",
    team: { orgId: "organization-1" },
    author: {
      id: "author-1",
      user: { name: "Post Author", email: "author@example.com" },
    },
    createdAt: new Date("2026-08-14T17:00:00.000Z"),
    title: document([{ type: "text", text: "Decision" }]),
    content: document([{ type: "text", text: "Decision discussion" }]),
  };

  interface ResolutionGatherOptions {
    requestedByMemberId: Option.Option<string>;
    anchorReplyId?: Option.Option<string>;
    resolutionNote?: Option.Option<{
      readonly id: string;
      readonly document: JSONContent;
    }>;
    comments?: readonly unknown[];
    fetchedMembers?: readonly unknown[];
    post?: unknown;
  }

  const gatherWithResolution = (options: ResolutionGatherOptions) =>
    gatherDecisionConversation({
      post: (options.post ?? resolutionPost) as never,
      comments: (options.comments ?? []) as never,
      anchorReplyId: options.anchorReplyId ?? Option.none(),
      resolutionNote: options.resolutionNote ?? Option.none(),
      requestedByMemberId: options.requestedByMemberId,
      referenceTime: "2026-08-14T18:00:00.000Z",
      timezone: "UTC",
    }).pipe(
      Effect.provide(
        Layer.succeed(PrismaService, {
          member: { findMany: vi.fn(() => Effect.succeed(options.fetchedMembers ?? [])) },
        } as never),
      ),
    );

  it.effect("uses profile names when the canonical user name is blank", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: Option.none(),
        post: {
          ...resolutionPost,
          author: {
            ...resolutionPost.author,
            user: {
              ...resolutionPost.author.user,
              name: " ",
              firstName: "Austin",
              lastName: "Powers",
            },
          },
        },
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Austin Powers", firstName: "Austin" },
      ]);
    }),
  );

  it.effect("records a participating resolver and resolve mode without an anchor", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: Option.some("author-1"),
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
      ]);
      expect(conversation.resolution).toEqual({ resolverMemberId: "author-1", mode: "resolve" });
    }),
  );

  it.effect("marks reply_and_resolve when the run is anchored to a closing reply", () =>
    Effect.gen(function* () {
      const comments = [
        {
          id: "reply-1",
          author: { id: "author-1", user: { name: "Post Author", email: "author@example.com" } },
          repliesToId: null,
          createdAt: new Date("2026-08-14T17:30:00.000Z"),
          content: document([{ type: "text", text: "Sounds good, let's do it" }]),
        },
      ];
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: Option.some("author-1"),
        anchorReplyId: Option.some("reply-1"),
        comments,
      });

      expect(conversation.resolution).toEqual({
        resolverMemberId: "author-1",
        mode: "reply_and_resolve",
      });
    }),
  );

  it.effect("captures a rich resolution note with its future Decision id", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: Option.some("author-1"),
        resolutionNote: Option.some({
          id: "decision-1",
          document: document([
            { type: "text", text: "Ship this with " },
            {
              type: "mention",
              attrs: { id: "owner-1", itemType: "person", text: "Spoofed owner" },
            },
          ]),
        }),
        fetchedMembers: [
          { id: "owner-1", user: { name: "Canonical Owner", email: "owner@example.com" } },
        ],
      });

      expect(conversation.resolution).toMatchObject({
        resolverMemberId: "author-1",
        mode: "resolve",
        note: {
          id: "decision-1",
        },
      });
      expect(conversation.resolution?.note?.content).toEqual(
        expect.arrayContaining([
          { type: "text", text: "Ship this with " },
          { type: "personMention", memberId: "owner-1" },
        ]),
      );
      expect(conversation.members).toContainEqual({
        memberId: "owner-1",
        displayName: "Canonical Owner",
        firstName: "Canonical Owner",
      });
      expect(JSON.stringify(conversation)).not.toContain("Spoofed owner");
    }),
  );

  it.effect("adds a non-participating organization resolver to the members", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: Option.some("lurker-1"),
        fetchedMembers: [
          { id: "lurker-1", user: { name: "Lurking Resolver", email: "lurker@example.com" } },
        ],
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
        { memberId: "lurker-1", displayName: "Lurking Resolver", firstName: "Lurking Resolver" },
      ]);
      expect(conversation.resolution).toEqual({ resolverMemberId: "lurker-1", mode: "resolve" });
    }),
  );

  it.effect("leaves the resolver null when they are not an organization member", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: Option.some("outsider-1"),
      });

      expect(conversation.resolution).toEqual({ resolverMemberId: null, mode: "resolve" });
      expect(JSON.stringify(conversation)).not.toContain("outsider-1");
    }),
  );

  it.effect("reports the domain error before decoding an oversized conversation", () =>
    Effect.gen(function* () {
      const error = yield* gatherWithResolution({
        requestedByMemberId: Option.none(),
        post: {
          ...resolutionPost,
          content: document([{ type: "text", text: "x".repeat(200_001) }]),
        },
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "DecisionConversationTooLargeError",
        conversationId: "post-1",
      });
    }),
  );
});
