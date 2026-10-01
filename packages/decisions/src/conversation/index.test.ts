import type { DecisionConversationSchema, DecisionResourceReference } from "./schemas";
import { describe, expect, it } from "@effect/vitest";
import { CUSTOM_EMOJI_CAPTION_MAX_LENGTH } from "@reintersect/effect/schema/customEmoji";
import { Array, Effect, Option, type Schema } from "effect";
import { decodePreparedDecisionConversation, prepareDecisionConversation } from "./index";
import { isAppMember, memberPromptName } from "./types";

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-plain-id",
  referenceTime: "2026-08-13T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [
    { type: "text", text: "Replica lag for " },
    { type: "personMention", memberId: "member-plain-id" },
  ],
  members: [
    { memberId: "member-plain-id", displayName: "Fabia" },
    { memberId: "another-plain-id", displayName: "Bruno" },
  ],
  messages: [
    {
      messageId: "post-not-a-cuid",
      kind: "post",
      authorMemberId: "member-plain-id",
      parentMessageId: null,
      createdAt: "2026-08-13T17:00:00.000Z",
      content: [{ type: "text", text: "A customer found stale data." }],
    },
    {
      messageId: "reply-not-a-cuid",
      kind: "reply",
      authorMemberId: "another-plain-id",
      parentMessageId: "post-not-a-cuid",
      createdAt: "2026-08-13T17:15:00.000Z",
      content: [{ type: "text", text: "I will investigate." }],
    },
  ],
} satisfies Schema.Schema.Type<typeof DecisionConversationSchema>;

describe("prepareDecisionConversation", () => {
  it.effect("builds deterministic root and reply text with opaque IDs", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDecisionConversation(conversation);

      expect(prepared.index.titleText).toBe("Replica lag for @Fabia");
      expect(Option.getOrThrow(prepared.index.messages.get("post-not-a-cuid")).text).toBe(
        "Replica lag for @Fabia\nA customer found stale data.",
      );
      expect(Option.getOrThrow(prepared.index.messages.get("reply-not-a-cuid")).text).toBe(
        "I will investigate.",
      );
      expect(prepared.index.messages.values()).toHaveLength(2);
      expect(prepared.index.messages.has("missing-message")).toBe(false);
    }),
  );

  it.effect("indexes typed object references and renders their labels into conversation text", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDecisionConversation({
        ...conversation,
        references: [
          {
            referenceId: "circle-plain-id",
            kind: "circle",
            label: "Launch",
            emoji: "🚀",
            contextLabel: null,
            description: null,
          },
        ],
        title: [
          { type: "text", text: "Plan for " },
          { type: "reference", kind: "circle", referenceId: "circle-plain-id" },
        ],
      });

      expect(prepared.index.titleText).toBe("Plan for @Launch");
      expect(prepared.index.references.values()).toHaveLength(1);
      expect(prepared.index.references.has("circle:circle-plain-id")).toBe(true);
    }),
  );

  it.effect("keeps circle and post references with the same raw ID distinct", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDecisionConversation({
        ...conversation,
        references: [
          {
            referenceId: "shared-id",
            kind: "circle",
            label: "Launch",
            emoji: "🚀",
            contextLabel: null,
            description: null,
          },
          {
            referenceId: "shared-id",
            kind: "post",
            label: "Rollout plan",
            emoji: "🚀",
            contextLabel: "Launch",
            context: null,
          },
        ],
        title: [
          { type: "reference", kind: "circle", referenceId: "shared-id" },
          { type: "text", text: " and " },
          { type: "reference", kind: "post", referenceId: "shared-id" },
        ],
      });

      expect(prepared.index.titleText).toBe("@Launch and @Rollout plan");
      expect(prepared.index.references.values()).toHaveLength(2);
      expect(prepared.index.references.has("circle:shared-id")).toBe(true);
      expect(prepared.index.references.has("post:shared-id")).toBe(true);
    }),
  );

  it.effect("rejects name bindings to members outside the conversation directory", () =>
    Effect.gen(function* () {
      const error = yield* prepareDecisionConversation({
        ...conversation,
        memberNameMatches: [{ name: "Tim", memberId: "missing-member" }],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["memberNameMatches", 0, "memberId"],
          message: "Unknown member reference",
        },
      ]);
    }),
  );

  it.effect("rejects duplicate and unknown object references", () =>
    Effect.gen(function* () {
      const reference = {
        referenceId: "circle-plain-id",
        kind: "circle" as const,
        label: "Launch",
        emoji: "🚀",
        contextLabel: null,
        description: null,
      };
      const error = yield* prepareDecisionConversation({
        ...conversation,
        references: [reference, reference],
        title: [{ type: "reference", kind: "circle", referenceId: "unknown-reference" }],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "duplicate_id",
          path: ["references"],
          message: "reference identity values must be unique",
        },
        {
          code: "unknown_reference",
          path: ["title", 0, "referenceId"],
          message: "Unknown object reference",
        },
      ]);
    }),
  );

  it.effect("accumulates semantic issues before returning the validation error", () =>
    Effect.gen(function* () {
      const invalid = {
        ...conversation,
        members: [...conversation.members, conversation.members[0]],
        messages: [
          ...conversation.messages,
          {
            ...conversation.messages[1],
            messageId: "reply-duplicate",
            authorMemberId: "missing-member",
            parentMessageId: "missing-message",
          },
        ],
      };
      const error = yield* prepareDecisionConversation(invalid).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues.map((issue) => issue.code)).toEqual([
        "duplicate_id",
        "unknown_reference",
        "unknown_reference",
      ]);
      expect(JSON.stringify(error)).not.toContain("missing-member");
      expect(JSON.stringify(error)).not.toContain("missing-message");
    }),
  );

  it.effect("rejects reactions from unknown members and counts below their members", () =>
    Effect.gen(function* () {
      const error = yield* prepareDecisionConversation({
        ...conversation,
        messages: [
          {
            ...conversation.messages[0],
            reactions: [
              { emoji: "👍", count: 3, memberIds: ["member-plain-id", "reactor-outside"] },
              { emoji: "🎉", count: 1, memberIds: ["member-plain-id", "another-plain-id"] },
            ],
          },
          conversation.messages[1],
        ],
      }).pipe(Effect.flip);

      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["messages", 0, "reactions", 0, "memberIds", 1],
          message: "Unknown member reference",
        },
        {
          code: "conversation_invariant",
          path: ["messages", 0, "reactions", 1, "count"],
          message: "A reaction count cannot be lower than its listed members",
        },
      ]);
    }),
  );

  it.effect("decodes conversations with reactions and a custom emoji legend", () =>
    Effect.gen(function* () {
      const withSignals = {
        ...conversation,
        messages: [
          {
            ...conversation.messages[0],
            reactions: [{ emoji: ":ship_it:", count: 14, memberIds: ["another-plain-id"] }],
          },
          conversation.messages[1],
        ],
        customEmoji: [{ name: ":ship_it:", meaning: null, removed: true }],
      };
      const prepared = yield* decodePreparedDecisionConversation(withSignals);
      const invalidName = yield* decodePreparedDecisionConversation({
        ...withSignals,
        customEmoji: [{ name: "ship_it", meaning: null, removed: false }],
      }).pipe(Effect.flip);

      expect(prepared.conversation).toEqual(withSignals);
      expect(invalidName._tag).toBe("ParseError");
    }),
  );

  it.effect("bounds a custom emoji meaning at the caption length", () =>
    Effect.gen(function* () {
      const withMeaning = (meaning: string) => ({
        ...conversation,
        customEmoji: [{ name: ":ship_it:", meaning, removed: false }],
      });
      const atLimit = withMeaning("a".repeat(CUSTOM_EMOJI_CAPTION_MAX_LENGTH));
      const prepared = yield* decodePreparedDecisionConversation(atLimit);
      const overLimit = yield* decodePreparedDecisionConversation(
        withMeaning("a".repeat(CUSTOM_EMOJI_CAPTION_MAX_LENGTH + 1)),
      ).pipe(Effect.flip);

      expect(prepared.conversation).toEqual(atLimit);
      expect(overLimit._tag).toBe("ParseError");
    }),
  );

  it.effect("requires reply_and_resolve anchors to reference a reply", () =>
    Effect.gen(function* () {
      const error = yield* prepareDecisionConversation({
        ...conversation,
        anchorMessageId: conversation.messages[0].messageId,
        resolution: {
          resolverMemberId: conversation.members[0].memberId,
          mode: "reply_and_resolve",
        },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues).toEqual([
        {
          code: "conversation_invariant",
          path: ["anchorMessageId"],
          message: "reply_and_resolve requires an anchorMessageId for a reply",
        },
      ]);
      expect(JSON.stringify(error)).not.toContain(conversation.messages[0].messageId);
    }),
  );

  it.effect("accepts reply anchors for reply_and_resolve", () =>
    Effect.gen(function* () {
      const prepared = yield* prepareDecisionConversation({
        ...conversation,
        anchorMessageId: conversation.messages[1].messageId,
        resolution: {
          resolverMemberId: conversation.members[0].memberId,
          mode: "reply_and_resolve",
        },
      });

      expect(prepared.conversation.anchorMessageId).toBe(conversation.messages[1].messageId);
    }),
  );

  it.effect("reports only an unknown reference for missing reply_and_resolve anchors", () =>
    Effect.gen(function* () {
      const missingAnchorMessageId = "missing-anchor-message";
      const error = yield* prepareDecisionConversation({
        ...conversation,
        anchorMessageId: missingAnchorMessageId,
        resolution: {
          resolverMemberId: conversation.members[0].memberId,
          mode: "reply_and_resolve",
        },
      }).pipe(Effect.flip);

      expect(error._tag).toBe("DecisionValidationError");
      expect(error.issues).toEqual([
        {
          code: "unknown_reference",
          path: ["anchorMessageId"],
          message: "Unknown message reference",
        },
      ]);
      expect(JSON.stringify(error)).not.toContain(missingAnchorMessageId);
    }),
  );

  it.effect("decodes stored members without a kind as people", () =>
    Effect.gen(function* () {
      const prepared = yield* decodePreparedDecisionConversation(conversation);

      expect(
        Array.map(prepared.conversation.members, (member) => isAppMember(member)),
      ).toStrictEqual([false, false]);
    }),
  );

  it.effect("accepts messages authored by a declared app member", () =>
    Effect.gen(function* () {
      const prepared = yield* decodePreparedDecisionConversation({
        ...conversation,
        members: [
          ...conversation.members,
          { memberId: "app-plain-id", displayName: "GitHub", kind: "app" },
        ],
        messages: [
          ...conversation.messages,
          {
            messageId: "app-reply-id",
            kind: "reply",
            authorMemberId: "app-plain-id",
            parentMessageId: "post-not-a-cuid",
            createdAt: "2026-08-13T17:20:00.000Z",
            content: [{ type: "text", text: "Deploy failed on main." }],
          },
        ],
      });

      expect(
        prepared.index.members.get("app-plain-id").pipe(Option.map((member) => member.kind)),
      ).toStrictEqual(Option.some("app"));
    }),
  );

  it.effect("keeps a maximum-length app name intact and suffixes it only for prompts", () =>
    Effect.gen(function* () {
      const names = ["G".repeat(199), "G".repeat(200)];
      const prepared = yield* decodePreparedDecisionConversation({
        ...conversation,
        members: [
          ...conversation.members,
          ...Array.map(names, (displayName, index) => ({
            memberId: `app-plain-id-${index}`,
            displayName,
            kind: "app" as const,
          })),
        ],
      });
      const apps = Array.filter(prepared.conversation.members, isAppMember);

      expect(Array.map(apps, (member) => member.displayName)).toStrictEqual(names);
      expect(Array.map(apps, memberPromptName)).toStrictEqual(
        Array.map(names, (name) => `${name} (app)`),
      );
    }),
  );

  it.effect("decodes structure and then applies semantic preparation", () =>
    Effect.gen(function* () {
      const prepared = yield* decodePreparedDecisionConversation(conversation);

      expect(prepared.conversation).toEqual(conversation);
      expect(
        prepared.index.members.get("member-plain-id").pipe(Option.map((member) => member.memberId)),
      ).toStrictEqual(Option.some("member-plain-id"));
    }),
  );
});

describe("resource references", () => {
  const part = (partId: string, truncated = false) => ({
    partId,
    kind: "comment" as const,
    author: "Dana",
    bot: false,
    url: null,
    text: `Text of ${partId}`,
    truncated,
    createdAt: null,
  });
  const resource: DecisionResourceReference = {
    referenceId: "linear:issue:REI-482",
    kind: "resource",
    label: "REI-482 · Retry the sync",
    emoji: null,
    provider: "linear",
    identifier: "REI-482",
    url: "https://linear.app/acme/issue/REI-482",
    contextLabel: "Linear issue",
    objectKind: "issue",
    state: "In Progress",
    linkedToPost: false,
    parts: [part("comment:1"), part("comment:2")],
    coverage: "complete",
    omittedKinds: [],
    capturedAt: "2026-09-24T10:00:00.000Z",
    unavailableReason: null,
  };
  const withResource = (override: Partial<DecisionResourceReference>) => ({
    ...conversation,
    references: [{ ...resource, ...override }],
    messages: [
      {
        ...conversation.messages[0],
        content: [
          { type: "text" as const, text: "See " },
          {
            type: "reference" as const,
            kind: "resource" as const,
            referenceId: resource.referenceId,
          },
        ],
      },
    ],
  });
  const issuesOf = (override: Partial<DecisionResourceReference>) =>
    decodePreparedDecisionConversation(withResource(override)).pipe(
      Effect.map(() => []),
      Effect.catchTag("DecisionValidationError", (error) =>
        Effect.succeed(error.issues.map((issue) => issue.message)),
      ),
    );

  it.effect("indexes a resource reference and renders its label into message text", () =>
    Effect.gen(function* () {
      const prepared = yield* decodePreparedDecisionConversation(withResource({}));

      expect(prepared.index.references.has("resource:linear:issue:REI-482")).toBe(true);
      expect(prepared.index.rootMessage.pipe(Option.map((message) => message.text))).toEqual(
        Option.some("Replica lag for @Fabia\nSee @REI-482 · Retry the sync"),
      );
    }),
  );

  it.effect(
    "rejects duplicate part ids, unavailable entries with parts, and dishonest coverage",
    () =>
      Effect.gen(function* () {
        expect(yield* issuesOf({ parts: [part("comment:1"), part("comment:1")] })).toEqual([
          "partId values must be unique",
        ]);
        expect(yield* issuesOf({ unavailableReason: "gone" })).toEqual([
          "An unavailable resource cannot carry quotable parts",
        ]);
        expect(yield* issuesOf({ parts: [part("comment:1", true)] })).toEqual([
          "Coverage must be partial exactly when parts were truncated or omitted",
        ]);
        expect(yield* issuesOf({ coverage: "partial" })).toEqual([
          "Coverage must be partial exactly when parts were truncated or omitted",
        ]);
        expect(yield* issuesOf({ coverage: "partial", omittedKinds: ["comment"] })).toEqual([]);
      }),
  );
});
