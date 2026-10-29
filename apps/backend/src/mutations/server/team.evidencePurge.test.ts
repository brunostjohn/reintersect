import type { StoryEvidenceRefKind } from "#mutations/server/stories/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { evidenceKeys, purgedEvidence } from "#mutations/server/stories/testFixtures";
import { teamServerMutators } from "#mutations/server/team";
import { teamMemberServerMutators } from "#mutations/server/teamMember";

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const seedCircleContent = Effect.fn("test.seedCircleContent")(function* (teamId: string) {
  const db = yield* PrismaService;

  const postId = createId();
  const replyId = createId();
  const messageId = createId();
  const callId = createId();
  const decisionRunId = createId();
  const decisionId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId,
      title: validParagraphContent,
      content: validParagraphContent,
      authorId: BRUNO_MEMBER_ID,
    },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: [
      { id: replyId, postId, content: validParagraphContent, authorId: BRUNO_MEMBER_ID },
      { id: messageId, teamId, content: validParagraphContent, authorId: BRUNO_MEMBER_ID },
      { teamId, content: validParagraphContent, authorId: BRUNO_MEMBER_ID },
    ],
  });
  yield* db.call.create({
    data: {
      id: callId,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      shareToken: `share-${callId}`,
      roomName: `call_${callId}`,
    },
  });
  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: decisionRunId, postId, requestedByMemberId: BRUNO_MEMBER_ID, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: decisionId,
      postId,
      sourceRunId: decisionRunId,
      titleText: "Ship the launch plan",
      document: validParagraphContent,
      summaryText: "The circle agreed to ship the launch plan.",
    },
  });

  return { postId, replyId, messageId, callId, decisionId };
});

const seedReplyElsewhere = Effect.gen(function* () {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      content: validParagraphContent,
      authorId: FABIA_MEMBER_ID,
    },
  });

  return id;
});

const seedCitations = Effect.fn("test.seedCitations")(function* (
  refs: ReadonlyArray<readonly [StoryEvidenceRefKind, string]>,
) {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: { organizationId: REINTERSECT_ORG_ID, audienceKind: "workspace", createdByKind: "agent" },
  });

  yield* db.storyDoc.create({
    data: { storyId: story.id, secretSalt: "salt", lensVersion: 1, schemaFingerprint: "fp" },
  });
  yield* db.storyCitation.createMany({
    data: refs.map(([refKind, refId], index) => ({
      organizationId: REINTERSECT_ORG_ID,
      storyId: story.id,
      blockId: `block-${index}`,
      refKind,
      refId,
    })),
  });
});

describe("[zero.server] team.delete story evidence purge", () => {
  it.effect(
    "queues the circle's cited conversations, messages, calls and decisions before the cascade",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
        const { slug } = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
        const { postId, replyId, messageId, callId, decisionId } = yield* seedCircleContent(teamId);
        const elsewhereId = yield* seedReplyElsewhere;

        yield* seedCitations([
          ["conversation", postId],
          ["chatMessage", replyId],
          ["chatMessage", messageId],
          ["call", callId],
          ["decision", decisionId],
          ["chatMessage", elsewhereId],
          ["call", createId()],
          ["dmMessage", createId()],
        ]);

        const result = yield* runMutator(teamServerMutators.delete, {
          args: { slug },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: replyId } }),
        ).toBeNull();
        expect(yield* db.call.findUnique({ where: { id: callId } })).toBeNull();
        expect(yield* purgedEvidence).toStrictEqual(
          evidenceKeys([
            ["conversation", postId],
            ["chatMessage", replyId],
            ["chatMessage", messageId],
            ["call", callId],
            ["decision", decisionId],
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues nothing for a circle no story cites",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
        const { slug } = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });

        yield* seedCircleContent(teamId);

        const result = yield* runMutator(teamServerMutators.delete, {
          args: { slug },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] teamMember.leave story evidence purge", () => {
  it.effect(
    "queues the cited messages when the sole owner's leave deletes the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedInternalCircle([{ memberId: BRUNO_MEMBER_ID, role: "owner" }]);
        const { messageId } = yield* seedCircleContent(teamId);

        yield* seedCitations([["chatMessage", messageId]]);

        const result = yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId },
          ctx: bruno,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.team.findUnique({ where: { id: teamId } })).toBeNull();
        expect(yield* purgedEvidence).toStrictEqual(evidenceKeys([["chatMessage", messageId]]));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues nothing when the circle survives the leave",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
        const { messageId } = yield* seedCircleContent(teamId);

        yield* seedCitations([["chatMessage", messageId]]);

        const result = yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId },
          ctx: fabia,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.team.findUnique({ where: { id: teamId } })).not.toBeNull();
        expect(yield* purgedEvidence).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
