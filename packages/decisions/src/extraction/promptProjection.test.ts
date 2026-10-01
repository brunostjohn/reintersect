import type { DecisionConversation } from "#conversation/schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import {
  decodePreparedDecisionConversation,
  prepareDecisionConversation,
} from "#conversation/index";
import { prepareDecisionExtraction } from "#extraction/context";

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-1",
  referenceTime: "2026-08-25T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: "reply-1",
  resolution: { resolverMemberId: "member-1", mode: "reply_and_resolve" },
  title: [{ type: "text", text: "Release plan" }],
  members: [
    { memberId: "member-1", displayName: "Austin" },
    { memberId: "member-2", displayName: "Bruno" },
  ],
  messages: [
    {
      messageId: "post-1",
      kind: "post",
      authorMemberId: "member-2",
      parentMessageId: null,
      createdAt: "2026-08-25T17:00:00.000Z",
      content: [
        { type: "text", text: "Should we ship today, " },
        { type: "personMention", memberId: "member-1" },
        { type: "text", text: "?" },
      ],
    },
    {
      messageId: "reply-1",
      kind: "reply",
      authorMemberId: "member-1",
      parentMessageId: "post-1",
      createdAt: "2026-08-25T17:30:00.000Z",
      content: [{ type: "text", text: "Let's ship it." }],
    },
    {
      messageId: "decision-1",
      kind: "resolution_note",
      authorMemberId: "member-1",
      parentMessageId: "post-1",
      createdAt: "2026-08-25T17:45:00.000Z",
      content: [
        { type: "text", text: "Wait for the status page first, " },
        { type: "personMention", memberId: "member-2" },
        { type: "text", text: "." },
      ],
    },
  ],
} satisfies DecisionConversation;

const prepareExtraction = Effect.fn("test.prepareDecisionExtraction")(function* (
  inputConversation: DecisionConversation,
) {
  const prepared = yield* prepareDecisionConversation(inputConversation);

  return prepareDecisionExtraction(prepared);
});

describe("extraction conversation projection", () => {
  it.effect("keeps remembered background visible outside all authored message text", () =>
    Effect.gen(function* () {
      const memoryContext = "Background from memory:\n- Release: Earlier releases used Friday.";
      const prepared = yield* decodePreparedDecisionConversation({
        ...conversation,
        memoryContext,
      });
      const { modelInput } = prepareDecisionExtraction(prepared);

      expect(modelInput.memoryContext).toBe(memoryContext);
      expect(prepared.conversation.messages).toEqual(conversation.messages);
      expect(
        modelInput.post.content
          .map((segment) => (segment.type === "text" ? segment.text : ""))
          .join(""),
      ).not.toContain(memoryContext);
      expect(
        prepared.index.messages.values().every((message) => !message.text.includes(memoryContext)),
      ).toBe(true);
    }),
  );

  it.effect("shows attachment context to extraction without making it quotable", () =>
    Effect.gen(function* () {
      const input = {
        ...conversation,
        messages: conversation.messages.map((message) =>
          message.kind === "resolution_note"
            ? message
            : { ...message, attachmentContext: "Image caption: release gate is amber" },
        ),
      } satisfies DecisionConversation;
      const prepared = yield* prepareDecisionConversation(input);
      const { modelInput } = prepareDecisionExtraction(prepared);

      expect(modelInput.post.attachmentContext).toBe("Image caption: release gate is amber");
      expect(modelInput.replies[0]?.attachmentContext).toBe("Image caption: release gate is amber");
      expect(Option.getOrThrow(prepared.index.messages.get("post-1")).text).not.toContain(
        "release gate is amber",
      );
      expect(Option.getOrThrow(prepared.index.messages.get("reply-1")).text).not.toContain(
        "release gate is amber",
      );
    }),
  );

  it.effect("accepts a truncated attachment block with its marker", () =>
    Effect.gen(function* () {
      const attachmentContext = `${"a".repeat(8000)} [truncated]`;
      const prepared = yield* decodePreparedDecisionConversation({
        ...conversation,
        messages: conversation.messages.map((message) =>
          message.kind === "post" ? { ...message, attachmentContext } : message,
        ),
      });
      const { modelInput } = prepareDecisionExtraction(prepared);

      expect(modelInput.post.attachmentContext).toBe(attachmentContext);
    }),
  );

  it.effect("projects optional closeout sources without exposing the stored resolution mode", () =>
    Effect.gen(function* () {
      const { modelInput: projected } = yield* prepareExtraction(conversation);

      expect(projected.resolution).toEqual({
        resolverMemberId: "m1",
        reply: { messageId: "reply-1" },
        note: {
          messageId: "decision-1",
          content: [
            { type: "text", text: "Wait for the status page first, " },
            { type: "personMention", memberId: "m2" },
            { type: "text", text: "." },
          ],
        },
      });
      expect(projected.replies).toEqual([
        expect.objectContaining({
          messageId: "reply-1",
          content: conversation.messages[1]?.content,
        }),
      ]);
      expect(projected).not.toHaveProperty("anchorMessageId");
      expect(projected.resolution).not.toHaveProperty("mode");
    }),
  );

  it.effect("represents a direct resolution by omitting both optional closeout sources", () =>
    Effect.gen(function* () {
      const { modelInput: projected } = yield* prepareExtraction({
        ...conversation,
        anchorMessageId: null,
        resolution: { resolverMemberId: "member-1", mode: "resolve" },
        messages: conversation.messages.slice(0, 2),
      });

      expect(projected.resolution).toEqual({ resolverMemberId: "m1" });
    }),
  );

  it.effect("replaces every member reference with a directory-ordered handle", () =>
    Effect.gen(function* () {
      const { modelInput: projected } = yield* prepareExtraction(conversation);

      expect(projected.members).toEqual([
        { memberId: "m1", displayName: "Austin" },
        { memberId: "m2", displayName: "Bruno" },
      ]);
      expect(projected.post.authorMemberId).toBe("m2");
      expect(projected.post.content).toEqual([
        { type: "text", text: "Should we ship today, " },
        { type: "personMention", memberId: "m1" },
        { type: "text", text: "?" },
      ]);
      expect(projected.replies[0]?.authorMemberId).toBe("m1");
      expect(JSON.stringify(projected)).not.toContain("member-1");
      expect(JSON.stringify(projected)).not.toContain("member-2");
    }),
  );

  it.effect("labels app members so the model can tell a system from a person", () =>
    Effect.gen(function* () {
      const { modelInput: projected } = yield* prepareExtraction({
        ...conversation,
        members: [
          ...conversation.members,
          { memberId: "app-1", displayName: "GitHub", kind: "app" },
        ],
      });

      expect(projected.members).toEqual([
        { memberId: "m1", displayName: "Austin" },
        { memberId: "m2", displayName: "Bruno" },
        { memberId: "m3", displayName: "GitHub (app)" },
      ]);
    }),
  );

  it.effect("projects object references as typed handles with deduplicated metadata", () =>
    Effect.gen(function* () {
      const circleId = "circle-persistent-id";
      const postId = "post-persistent-id";
      const { modelInput: projected } = yield* prepareExtraction({
        ...conversation,
        references: [
          {
            referenceId: circleId,
            kind: "circle",
            label: "Launch",
            emoji: "🚀",
            contextLabel: null,
            description: "Coordinates the platform launch.",
          },
          {
            referenceId: postId,
            kind: "post",
            label: "Launch",
            emoji: "🚀",
            contextLabel: "Platform",
            context: {
              type: "decision",
              title: "Approve launch",
              summary: "The team approved the staged launch.",
            },
          },
        ],
        title: [
          { type: "text", text: "Plan in " },
          { type: "reference", kind: "circle", referenceId: circleId },
          { type: "text", text: " using " },
          { type: "reference", kind: "post", referenceId: postId },
        ],
      });

      expect(projected.post.title).toEqual([
        { type: "text", text: "Plan in " },
        { type: "reference", kind: "circle", referenceId: "r1" },
        { type: "text", text: " using " },
        { type: "reference", kind: "post", referenceId: "r2" },
      ]);
      expect(projected.references).toEqual([
        {
          referenceId: "r1",
          kind: "circle",
          name: "Launch",
          description: "Coordinates the platform launch.",
        },
        {
          referenceId: "r2",
          kind: "post",
          title: "Launch",
          circleName: "Platform",
          context: {
            type: "decision",
            title: "Approve launch",
            summary: "The team approved the staged launch.",
          },
        },
      ]);
      expect(JSON.stringify(projected)).not.toContain(circleId);
      expect(JSON.stringify(projected)).not.toContain(postId);
    }),
  );

  it.effect("projects reactions with member handles and the custom emoji legend", () =>
    Effect.gen(function* () {
      const [post, reply, note] = conversation.messages;
      const { modelInput: projected } = yield* prepareExtraction({
        ...conversation,
        messages: [
          {
            ...post,
            reactions: [{ emoji: ":ship_it:", count: 3, memberIds: ["member-1", "member-2"] }],
          },
          { ...reply, reactions: [{ emoji: "👍", count: 1, memberIds: ["member-2"] }] },
          note,
        ],
        customEmoji: [
          { name: ":ship_it:", meaning: "approved, ready to ship", removed: false },
          { name: ":old_yes:", meaning: "agreed", removed: true },
        ],
      });

      expect(projected.post.reactions).toEqual([
        { emoji: ":ship_it:", count: 3, by: ["m1", "m2"] },
      ]);
      expect(projected.replies[0]?.reactions).toEqual([{ emoji: "👍", count: 1, by: ["m2"] }]);
      expect(projected.customEmoji).toEqual([
        { name: ":ship_it:", meaning: "approved, ready to ship" },
        { name: ":old_yes:", meaning: "agreed" },
      ]);
      expect(JSON.stringify(projected)).not.toContain("member-1");
      expect(JSON.stringify(projected)).not.toContain("removed");
    }),
  );

  it.effect("omits reaction and legend keys when there are none", () =>
    Effect.gen(function* () {
      const { modelInput: projected } = yield* prepareExtraction({
        ...conversation,
        messages: [
          { ...conversation.messages[0], reactions: [] },
          ...conversation.messages.slice(1),
        ],
        customEmoji: [],
      });

      expect(projected.post).not.toHaveProperty("reactions");
      expect(projected.replies[0]).not.toHaveProperty("reactions");
      expect(projected).not.toHaveProperty("customEmoji");
    }),
  );

  it.effect("returns a sealed registry mapping each handle back to its stored member", () =>
    Effect.gen(function* () {
      const { handles } = yield* prepareExtraction(conversation);

      expect(handles.resolve("member", "m1")).toEqual(
        Option.some({ kind: "member", memberId: "member-1" }),
      );
      expect(handles.resolve("member", "m2")).toEqual(
        Option.some({ kind: "member", memberId: "member-2" }),
      );
      expect(handles.resolve("member", "m3")).toEqual(Option.none());
      expect(handles.resolve("reference", "r1")).toEqual(Option.none());
      expect(() =>
        handles.intern({
          kind: "member",
          identity: "member-3",
          value: { kind: "member", memberId: "member-3" },
        }),
      ).toThrow("sealed");
    }),
  );

  it.effect("keeps registries request-local while assigning identical handles", () =>
    Effect.gen(function* () {
      const first = yield* prepareExtraction(conversation);
      const second = yield* prepareExtraction(conversation);

      expect(second.handles).not.toBe(first.handles);
      expect(second.modelInput).toEqual(first.modelInput);
      expect(second.handles.entries()).toEqual(first.handles.entries());
    }),
  );
});

describe("resource directory projection", () => {
  it.effect("lists a resource with its parts, coverage, and the messages that share it", () =>
    Effect.gen(function* () {
      const issueRef = "linear:issue:REI-482";
      const { modelInput: projected } = yield* prepareExtraction({
        ...conversation,
        references: [
          {
            referenceId: issueRef,
            kind: "resource",
            label: "REI-482 · Retry the sync",
            emoji: null,
            provider: "linear",
            identifier: "REI-482",
            url: "https://linear.app/acme/issue/REI-482",
            contextLabel: "Linear issue",
            objectKind: "issue",
            state: "In Progress",
            linkedToPost: true,
            parts: [
              {
                partId: "body",
                kind: "body",
                author: "Morgan",
                bot: false,
                url: "https://linear.app/acme/issue/REI-482",
                text: "The sync fails on page two.",
                truncated: true,
                createdAt: "2026-08-25T16:00:00.000Z",
              },
            ],
            coverage: "partial",
            omittedKinds: ["comment"],
            capturedAt: "2026-08-25T18:00:00.000Z",
            unavailableReason: null,
          },
        ],
        messages: [
          conversation.messages[0],
          {
            ...conversation.messages[1],
            content: [
              { type: "text", text: "Let's ship it, see " },
              { type: "reference", kind: "resource", referenceId: issueRef },
            ],
          },
          conversation.messages[2],
        ],
      } as DecisionConversation);

      expect(projected.references).toEqual([
        {
          referenceId: "r1",
          kind: "resource",
          provider: "linear",
          objectKind: "issue",
          title: "REI-482 · Retry the sync",
          state: "In Progress",
          linkedToPost: true,
          sharedIn: ["reply-1"],
          coverage: "partial",
          omittedKinds: ["comment"],
          unavailableReason: null,
          parts: [
            {
              partId: "body",
              kind: "body",
              author: "Morgan",
              bot: false,
              createdAt: "2026-08-25T16:00:00.000Z",
              truncated: true,
              text: "The sync fails on page two.",
            },
          ],
        },
      ]);
      expect(projected.replies[0]?.content).toEqual([
        { type: "text", text: "Let's ship it, see " },
        { type: "reference", kind: "resource", referenceId: "r1" },
      ]);
      expect(JSON.stringify(projected)).not.toContain(issueRef);
      expect(JSON.stringify(projected)).not.toContain("https://linear.app");
    }),
  );
});
