import type { DecisionConversation } from "@reintersect/decisions";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { DecisionConversationSchema, DecisionMemberSchema } from "@reintersect/decisions";
import { Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { gatherDecisionMembers } from "#decisions/gatherMembers";

const DIRECTORY_MEMBER_NAME = `Mira ${"R".repeat(197)}`;
const LONG_REQUESTER_FIRST_NAME = "R".repeat(201);

interface GatherDecisionMembersOptions {
  readonly directoryMembers: ReadonlyArray<DirectoryMemberRow>;
  readonly sourceText: string;
  readonly requesterFirstName?: string;
}

interface DirectoryMemberRow {
  readonly id: string;
  readonly user: {
    readonly name: string;
    readonly firstName: string | null;
    readonly lastName: string | null;
  };
}

const gather = ({
  directoryMembers,
  sourceText,
  requesterFirstName = "Requested",
}: GatherDecisionMembersOptions) => {
  const messageSegments = [[{ type: "text" as const, text: sourceText }]];
  const findMany = vi
    .fn()
    .mockReturnValueOnce(
      Effect.succeed([
        {
          id: "requester",
          user: { name: "Requested User", firstName: requesterFirstName, lastName: "User" },
        },
      ]),
    )
    .mockReturnValueOnce(Effect.succeed(directoryMembers));

  return gatherDecisionMembers({
    organizationId: "organization-1",
    postId: "post-1",
    authors: [],
    messageSegments,
    requestedByMemberId: "requester",
    reactorMemberIds: [],
  }).pipe(
    Effect.tap(() =>
      Effect.sync(() => expect(messageSegments).toEqual([[{ type: "text", text: sourceText }]])),
    ),
    Effect.provide(Layer.succeed(PrismaService, { member: { findMany } } as never)),
  );
};

const decodeConversation = (options: {
  readonly gathered: Pick<
    DecisionConversation,
    "members" | "memberNameMatches" | "ambiguousMemberNames"
  >;
  readonly sourceText: string;
}) =>
  Schema.decodeUnknown(DecisionConversationSchema)({
    schemaVersion: "1",
    conversationId: "conversation-1",
    referenceTime: "2026-09-30T10:00:00.000Z",
    timezone: "UTC",
    anchorMessageId: null,
    title: [{ type: "text", text: options.sourceText }],
    ...options.gathered,
    messages: [
      {
        messageId: "post-1",
        kind: "post",
        authorMemberId: "requester",
        parentMessageId: null,
        createdAt: "2026-09-30T10:00:00.000Z",
        content: [{ type: "text", text: options.sourceText }],
      },
    ],
  });

describe("gatherDecisionMembers", () => {
  it.effect("bounds a long directory display name while resolving a short name", () =>
    Effect.gen(function* () {
      const sourceText = "Mira owns the task.";
      const result = yield* gather({
        directoryMembers: [
          {
            id: "directory-member",
            user: { name: DIRECTORY_MEMBER_NAME, firstName: null, lastName: null },
          },
        ],
        sourceText,
      });
      const member = result.members.find(({ memberId }) => memberId === "directory-member");
      const decodedMember = yield* Schema.decodeUnknown(DecisionMemberSchema)(member);

      expect(member).toEqual({
        memberId: "directory-member",
        displayName: DIRECTORY_MEMBER_NAME.slice(0, 200),
      });
      expect(decodedMember).toEqual(member);
      expect(result.memberNameMatches).toEqual([{ name: "Mira", memberId: "directory-member" }]);
      const conversation = yield* decodeConversation({ gathered: result, sourceText });

      expect(conversation.messages[0]?.content).toEqual([{ type: "text", text: sourceText }]);
    }),
  );

  it.effect("bounds a fetched member first name while preserving its display name", () =>
    Effect.gen(function* () {
      const sourceText = "A task without a directory mention.";
      const result = yield* gather({
        directoryMembers: [],
        sourceText,
        requesterFirstName: LONG_REQUESTER_FIRST_NAME,
      });
      const requester = result.members.find(({ memberId }) => memberId === "requester");
      const decodedRequester = yield* Schema.decodeUnknown(DecisionMemberSchema)(requester);

      expect(decodedRequester).toEqual({
        memberId: "requester",
        displayName: "Requested User",
        firstName: LONG_REQUESTER_FIRST_NAME.slice(0, 200),
      });
      yield* decodeConversation({ gathered: result, sourceText });
    }),
  );

  it.effect("omits overlong match metadata while preserving the authored name", () =>
    Effect.gen(function* () {
      const sourceText = `${DIRECTORY_MEMBER_NAME} owns the task.`;
      const result = yield* gather({
        directoryMembers: [
          {
            id: "directory-member",
            user: { name: DIRECTORY_MEMBER_NAME, firstName: null, lastName: null },
          },
        ],
        sourceText,
      });
      const conversation = yield* decodeConversation({ gathered: result, sourceText });

      expect(result.members).toContainEqual({
        memberId: "directory-member",
        displayName: DIRECTORY_MEMBER_NAME.slice(0, 200),
      });
      expect(result.memberNameMatches).toEqual([]);
      expect(conversation.title).toEqual([{ type: "text", text: sourceText }]);
      expect(conversation.messages[0]?.content).toEqual([{ type: "text", text: sourceText }]);
    }),
  );

  it.effect("omits overlong ambiguous-name metadata", () =>
    Effect.gen(function* () {
      const sourceText = `${DIRECTORY_MEMBER_NAME} owns the task.`;
      const result = yield* gather({
        directoryMembers: [
          {
            id: "directory-member-1",
            user: { name: DIRECTORY_MEMBER_NAME, firstName: null, lastName: null },
          },
          {
            id: "directory-member-2",
            user: { name: DIRECTORY_MEMBER_NAME, firstName: null, lastName: null },
          },
        ],
        sourceText,
      });
      const conversation = yield* decodeConversation({ gathered: result, sourceText });

      expect(result.ambiguousMemberNames).toEqual([]);
      expect(result.members.map(({ memberId }) => memberId)).toEqual(["requester"]);
      expect(conversation.title).toEqual([{ type: "text", text: sourceText }]);
      expect(conversation.messages[0]?.content).toEqual([{ type: "text", text: sourceText }]);
    }),
  );
});
