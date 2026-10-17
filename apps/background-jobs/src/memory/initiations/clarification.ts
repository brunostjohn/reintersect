import type { Prisma } from "@reintersect/database";
import type { TranscriptRowsOptions } from "@reintersect/database/agentTranscript";
import type { Cause } from "effect";
import type { InitiationModel } from "#memory/initiations/model";
import { createId } from "@paralleldrive/cuid2";
import { scrubSecretShapes } from "@reintersect/agent-memory";
import { AGENT_INITIATION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { transcriptMessageData } from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService } from "@reintersect/effect/services";
import {
  neutralizeSystemMetadataSentinel,
  profileName,
  redactSecrets,
} from "@reintersect/effect/utils";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { createTranscriptRows } from "#ai/transcript/index";
import { Notifications } from "#exports/services/notifications";
import { memoryExtrasOn } from "#memory/extrasFlag";
import {
  clarificationBrief,
  clarificationOpener,
  handoverQuote,
  INITIATION_TITLES,
} from "#memory/initiations/copy";
import { initiationModel } from "#memory/initiations/model";
import { UNNAMED_MEMBER } from "#memory/scopes";

const CLARIFICATION_JOB = "memory-clarification";

const CLARIFICATION_TRIGGER = "memory_clarification" as const;

export const CLARIFICATION_POST_MAX_AGE = Duration.days(7);

export const clarificationSubjectKey = ({
  postId,
  roleSlug,
}: {
  readonly postId: string;
  readonly roleSlug: string;
}) => `role_handover:${postId}:${roleSlug}`;

const CLARIFICATION_POST_SELECT = {
  id: true,
  authorId: true,
  content: true,
  createdAt: true,
  teamId: true,
  title: true,
  author: {
    select: {
      member: {
        select: {
          agentInitiationsEnabled: true,
          deactivated: true,
          organizationId: true,
          userId: true,
          user: { select: { firstName: true, lastName: true } },
        },
      },
    },
  },
  team: { select: { name: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

type ClarificationPost = Prisma.TeamMessageBoardPostGetPayload<{
  select: typeof CLARIFICATION_POST_SELECT;
}>;

export interface OpenMemoryClarificationOptions {
  readonly candidateMemberIds: ReadonlyArray<string>;
  readonly newHolderMemberId: string;
  readonly postId: string;
  readonly question: string;
  readonly role: string;
  readonly roleSlug: string;
}

const safeText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();

const memberNames = Effect.fn("memory.clarification.names")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(memberIds)) return new Map<string, string>();

  const members = yield* db.member.findMany({
    select: { id: true, user: { select: { firstName: true, lastName: true } } },
    where: { id: { in: [...memberIds] } },
  });

  return new Map(
    Array.map(members, ({ id, user }) => [id, profileName(user, UNNAMED_MEMBER)] as const),
  );
});

interface ClarificationTextOptions {
  readonly candidateNames: ReadonlyArray<string>;
  readonly newHolderName: string;
  readonly post: ClarificationPost;
  readonly question: string;
  readonly role: string;
}

const clarificationText = Effect.fn("memory.clarification.text")(function* ({
  candidateNames,
  newHolderName,
  post,
  question,
  role,
}: ClarificationTextOptions) {
  const title = yield* convertToMarkdown("title", post.title);
  const body = yield* convertToMarkdown("posts", post.content);
  const authorName = profileName(post.author.member?.user, UNNAMED_MEMBER);
  const postTitle = safeText(title);
  const quote = handoverQuote({
    holderName: newHolderName,
    role,
    text: safeText(`${title}\n\n${body}`),
  });

  return Option.map(quote, (line) => ({
    brief: clarificationBrief({
      authorName,
      candidateNames,
      circleId: post.teamId,
      circleName: post.team.name,
      newHolderName,
      postId: post.id,
      postTitle,
      question,
      quote: line,
      role,
    }),
    opener: clarificationOpener({
      authorName,
      circleId: post.teamId,
      circleName: post.team.name,
      memberId: post.authorId,
      question,
      quote: line,
    }),
  }));
});

interface CreateClarificationConversationOptions {
  readonly brief: string;
  readonly conversationId: string;
  readonly model: InitiationModel;
  readonly now: Date;
  readonly opener: string;
  readonly organizationId: string;
  readonly post: ClarificationPost;
}

const createClarificationConversation = Effect.fn("memory.clarification.createConversation")(
  function* ({
    brief,
    conversationId,
    model,
    now,
    opener,
    organizationId,
    post,
  }: CreateClarificationConversationOptions) {
    const db = yield* PrismaService;

    const systemEventId = createId();
    const assistantMessageId = createId();
    const briefEventId = createUlid(now.getTime());
    const openerEventId = createUlid(now.getTime() + 1);
    const message = {
      id: assistantMessageId,
      parts: [{ type: "text", text: opener, state: "done" }],
      metadata: { timing: { startedAt: now.getTime(), finishedAt: now.getTime(), steps: [] } },
    } satisfies TranscriptRowsOptions["message"];
    const rows = transcriptRows({
      conversationId,
      parentEvent: { id: openerEventId, sortPath: openerEventId },
      message,
      settled: true,
    });

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: post.authorId,
            organizationId,
            purpose: "chat",
            title: INITIATION_TITLES[CLARIFICATION_TRIGGER],
            initiatedFromPostId: post.id,
            modelProvider: model.modelProvider,
            modelId: model.modelId,
            reasoningEffort: model.reasoningEffort,
            state: { create: { eventCount: 2, messageCount: 1 } },
            lastMessageAt: now,
            lastRespondedAt: now,
            lastRespondedById: post.authorId,
            participants: { create: { memberId: post.authorId, lastParticipatedAt: now } },
            sharedWithCircles: { create: { teamId: post.teamId, permission: "readWrite" } },
            systemEvents: {
              create: {
                id: systemEventId,
                kind: AGENT_INITIATION_SYSTEM_EVENT_KIND,
                data: { summary: brief },
              },
            },
            assistantMessages: {
              create: {
                id: assistantMessageId,
                ...transcriptMessageData({ message, rows, seededAt: now }),
                modelProvider: model.modelProvider,
                modelId: model.modelId,
                reasoningEffort: model.reasoningEffort,
              },
            },
          },
        });

        yield* db.memberAgentConversationEvent.createMany({
          data: [
            { id: briefEventId, conversationId, sortPath: briefEventId, systemEventId },
            { id: openerEventId, conversationId, sortPath: openerEventId, assistantMessageId },
          ],
        });
        yield* createTranscriptRows(rows);
      }),
    );
  },
);

interface FailClarificationOptions {
  readonly cause: Cause.Cause<unknown>;
  readonly conversationId: string;
  readonly initiationId: string;
}

const failClarification = Effect.fn("memory.clarification.fail")(function* ({
  cause,
  conversationId,
  initiationId,
}: FailClarificationOptions) {
  const db = yield* PrismaService;

  yield* Effect.logError("Failed to open a memory clarification conversation", {
    cause,
    conversationId,
    initiationId,
  });
  yield* db.memberAgentConversation
    .deleteMany({ where: { id: conversationId } })
    .pipe(Effect.ignore);
  yield* db.memberAgentInitiation
    .deleteMany({ where: { id: initiationId, status: "pending" } })
    .pipe(Effect.ignore);
});

const skip = (reason: string, postId: string, role: string) =>
  Effect.logInfo("Skipped a memory clarification", { postId, reason, role });

export const openMemoryClarification = Effect.fn("memory.clarification.open")(function* ({
  candidateMemberIds,
  newHolderMemberId,
  postId,
  question,
  role,
  roleSlug,
}: OpenMemoryClarificationOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const notify = yield* Notifications;

  const found = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: postId }, select: CLARIFICATION_POST_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return yield* skip("post_gone", postId, role);

  const post = found.value;
  const { member: author } = post.author;

  if (author === null) return yield* skip("inactive", postId, role);

  const { organizationId, userId } = author;
  const now = new Date(yield* Clock.currentTimeMillis);

  if (now.getTime() - post.createdAt.getTime() > Duration.toMillis(CLARIFICATION_POST_MAX_AGE)) {
    return yield* skip("post_too_old", postId, role);
  }

  const extrasOn = yield* memoryExtrasOn({ job: CLARIFICATION_JOB, organizationId, userId });

  if (!extrasOn) return;

  if (author.deactivated) return yield* skip("inactive", postId, role);

  if (!author.agentInitiationsEnabled) {
    return yield* skip("disabled_by_member", postId, role);
  }

  const answered = yield* db.memberAgentConversation.count({
    where: {
      initiatedFromPostId: postId,
      memberId: post.authorId,
      purpose: "chat",
      deletedAt: null,
      userMessages: { some: {} },
    },
  });

  if (answered > 0) return yield* skip("already_answered", postId, role);

  const model = yield* initiationModel({ memberId: post.authorId, organizationId, userId });

  if (Option.isNone(model)) return yield* skip("no_model", postId, role);

  const names = yield* memberNames([newHolderMemberId, ...candidateMemberIds]);
  const text = yield* clarificationText({
    candidateNames: Array.filterMap(candidateMemberIds, (id) => Option.fromNullable(names.get(id))),
    newHolderName: names.get(newHolderMemberId) ?? UNNAMED_MEMBER,
    post,
    question,
    role,
  });

  if (Option.isNone(text)) return yield* skip("post_empty", postId, role);

  const initiationId = createId();
  const claimed = yield* db.memberAgentInitiation.createMany({
    data: [
      {
        id: initiationId,
        organizationId,
        memberId: post.authorId,
        dayLocal: null,
        subjectKey: clarificationSubjectKey({ postId, roleSlug }),
        trigger: CLARIFICATION_TRIGGER,
        status: "pending" as const,
        memoryIds: [],
      },
    ],
    skipDuplicates: true,
  });

  if (claimed.count === 0) return yield* skip("already_asked", postId, role);

  const conversationId = createId();

  yield* Effect.gen(function* () {
    yield* createClarificationConversation({
      organizationId,
      brief: text.value.brief,
      conversationId,
      model: model.value,
      now,
      opener: text.value.opener,
      post,
    });
    yield* db.memberAgentInitiation.updateMany({
      where: { id: initiationId, status: "pending" },
      data: { status: "opened", conversationId },
    });
  }).pipe(Effect.onError((cause) => failClarification({ cause, conversationId, initiationId })));
  yield* notify("agent-conversation-initiated", {
    payload: { conversationId, body: question },
    idempotencyKey: conversationId,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to queue the memory clarification notification", {
        cause,
        conversationId,
      }),
    ),
  );
  yield* analytics
    .forSubject({ memberId: post.authorId, orgId: organizationId, userId })
    .capture("agent_conversation_initiated", {
      conversation_id: conversationId,
      initiation_id: initiationId,
      trigger: CLARIFICATION_TRIGGER,
      memory_count: 0,
      model_provider: model.value.modelProvider,
      model_id: model.value.modelId,
      $insert_id: `agent-initiation-${initiationId}`,
    });
});
