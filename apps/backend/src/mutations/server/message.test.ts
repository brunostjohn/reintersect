import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { RecentActivityTest } from "@reintersect/effect/test";
import { documentNode, makePollNode } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import {
  createAllDbsLayer,
  createServerTestLayer,
  emptyContent,
  expectParseError,
  filePlaceholderContent,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { messageServerMutators } from "#mutations/server/message";

const contentMentioning = (memberId: string) => ({
  type: "doc" as const,
  content: [
    {
      type: "paragraph",
      content: [
        { type: "mention", attrs: { id: memberId, itemType: "person", text: "Mentioned" } },
      ],
    },
  ],
});

describe("[zero.server] message.create", () => {
  it.effect(
    "records the sent message in the sender's recent activity",
    Effect.fn(
      function* () {
        const recentActivity = yield* RecentActivityTest;
        const id = createId();

        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* recentActivity.getRecorded).toMatchObject([
          {
            memberId: BRUNO_MEMBER_ID,
            entry: { kind: "dmSent", messageId: id, toMemberId: FABIA_MEMBER_ID },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules exactly one direct-message notification when the recipient is mentioned",
    Effect.fn(
      function* () {
        const notifications = yield* NotificationsTest;
        const id = createId();

        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: contentMentioning(FABIA_MEMBER_ID),
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* notifications.getScheduledNotifications).toEqual([
          {
            id: "new-direct-message",
            payload: {
              messageId: id,
            },
            actorId: BRUNO_MEMBER_ID,
            idempotencyKey: `message-${id}`,
            options: {},
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules exactly one direct-message notification without a mention",
    Effect.fn(
      function* () {
        const notifications = yield* NotificationsTest;
        const id = createId();

        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        expect(yield* notifications.getScheduledNotifications).toEqual([
          {
            id: "new-direct-message",
            payload: {
              messageId: id,
            },
            actorId: BRUNO_MEMBER_ID,
            idempotencyKey: `message-${id}`,
            options: {},
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(messageServerMutators.create, {
          args: {
            id: "not-a-valid-cuid",
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(mutatorResult, "Invalid cuid2 ID");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with InvalidTiptapContentError for empty content",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageServerMutators.create, {
          args: {
            id: createId(),
            content: emptyContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(result, "Content is empty");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with ParseError for content with placeholder nodes",
    Effect.fn(
      function* () {
        const result = yield* runMutator(messageServerMutators.create, {
          args: {
            id: createId(),
            content: filePlaceholderContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(result, "Content has placeholder nodes");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] message.create — activation milestones", () => {
  it.effect(
    "should schedule the sentDm activation job on a DM",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(messageServerMutators.create, {
          args: {
            id: createId(),
            content: validParagraphContent,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const activationJobs = jobs.filter(
          (job) => job.jobId === "record-user-activation-in-marketing",
        );

        expect(activationJobs).toHaveLength(1);
        expect(activationJobs[0]?.payload).toEqual({ userId: BRUNO_USER_ID, milestone: "sentDm" });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-sentDm-${BRUNO_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

it.effect("rejects poll authoring in direct messages", () =>
  Effect.gen(function* () {
    const content = documentNode([
      makePollNode({
        id: createId(),
        question: "When?",
        options: [
          { id: createId(), label: "Monday" },
          { id: createId(), label: "Tuesday" },
        ],
        allowMultiple: false,
        closesAt: null,
        published: false,
      }),
    ]);
    const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };
    const create = yield* runMutator(messageServerMutators.create, {
      args: {
        id: createId(),
        content,
        toMemberId: FABIA_MEMBER_ID,
        createdAt: Date.now(),
        conversationId: createId(),
        reverseConversationId: createId(),
      },
      ctx,
    }).pipe(Effect.exit);
    const edit = yield* runMutator(messageServerMutators.edit, {
      args: { id: createId(), content },
      ctx,
    }).pipe(Effect.exit);
    expectParseError(create, "Polls belong in posts or replies");
    expectParseError(edit, "Polls belong in posts or replies");
  }).pipe(
    Effect.provide(createServerTestLayer({ seed: true })),
    Effect.withConfigProvider(MockConfigProvider),
  ),
);
