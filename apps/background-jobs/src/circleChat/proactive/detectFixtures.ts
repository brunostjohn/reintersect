import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type {
  ScheduleUnpromptedTurnOptions,
  UnpromptedScheduleOutcome,
} from "#circleAgent/unpromptedTypes";
import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { MeilisearchTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Context, Effect, Layer, Option, Ref, Schema } from "effect";
import { CircleAgentUnpromptedScheduling } from "#circleAgent/unpromptedTypes";
import { CardTaskModel } from "#circleChat/cards/model";
import { PROACTIVE_NOW } from "./testFixtures.ts";

export const JUDGE_COST_USD = 0.02;

export class UnpromptedScheduleRecorder extends Context.Tag(
  "@reintersect/background-jobs/test/UnpromptedScheduleRecorder",
)<UnpromptedScheduleRecorder, Ref.Ref<ReadonlyArray<ScheduleUnpromptedTurnOptions>>>() {}

export class JudgeCalls extends Context.Tag("@reintersect/background-jobs/test/JudgeCalls")<
  JudgeCalls,
  Ref.Ref<number>
>() {}

const recordingScheduler = (outcome: UnpromptedScheduleOutcome) =>
  Layer.unwrapEffect(
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<ScheduleUnpromptedTurnOptions>>([]);

      return Layer.merge(
        Layer.succeed(UnpromptedScheduleRecorder, calls),
        Layer.succeed(CircleAgentUnpromptedScheduling, {
          schedule: (options) => Ref.update(calls, Array.append(options)).pipe(Effect.as(outcome)),
        }),
      );
    }),
  );

const answeringJudge = (answer: unknown) =>
  Layer.unwrapEffect(
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      return Layer.merge(
        Layer.succeed(JudgeCalls, calls),
        Layer.succeed(
          CardTaskModel,
          new CardTaskModel({
            generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
              Ref.update(calls, (count) => count + 1).pipe(
                Effect.as<CardModelResponse<A>>({
                  value: Schema.decodeUnknownOption(request.schema)(answer),
                  costUsd: Option.some(JUDGE_COST_USD),
                }),
              ),
          }),
        ),
      );
    }),
  );

export interface DetectLayerOptions {
  readonly judgeAnswer?: unknown;
  readonly outcome?: UnpromptedScheduleOutcome;
}

export const detectTestLayer = ({ judgeAnswer = {}, outcome = "scheduled" }: DetectLayerOptions) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    MeilisearchTestLayer,
    RedisTestLayer,
    AiObservabilityDisabled,
    answeringJudge(judgeAnswer),
    recordingScheduler(outcome),
  );

export const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(
    ConfigProvider.fromMap(new Map(entries)).pipe(
      ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
    ),
  );

export interface CircleFixture {
  readonly visibility: "public" | "private";
  readonly agentLevel?: CircleAgentLevel;
  readonly memberIds?: ReadonlyArray<string>;
}

export const seedCircle = Effect.fn("test.detect.circle")(function* ({
  visibility,
  agentLevel,
  memberIds = [],
}: CircleFixture) {
  const db = yield* PrismaService;

  const slug = `circle-${createId()}`;
  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: slug,
      slug,
      emoji: "💬",
      orgId: REINTERSECT_ORG_ID,
      visibility,
      agentLevel: agentLevel ?? null,
      head: { create: { createdAt: new Date(PROACTIVE_NOW) } },
    },
    select: { id: true },
  });

  yield* db.teamMember.createMany({
    data: Array.map(memberIds, (memberId) => ({
      teamId: team.id,
      memberId,
      role: "member" as const,
    })),
  });

  return team.id;
});

export interface ChatLine {
  readonly authorId: string;
  readonly text: string;
  readonly at: Date;
}

export interface ChatFixture {
  readonly teamId: string;
  readonly title: string;
  readonly lines: Array.NonEmptyReadonlyArray<ChatLine>;
}

export const seedChat = Effect.fn("test.detect.chat")(function* ({
  teamId,
  title,
  lines,
}: ChatFixture) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(title),
      content: textDocument(title),
      fromChat: true,
    },
    select: { id: true },
  });
  const messages = Array.map(lines, (line) => ({ ...line, id: createId() }));

  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.map(messages, ({ id, authorId, text, at }) => ({
      id,
      teamId,
      postId: post.id,
      authorId,
      filing: "machine" as const,
      content: textDocument(text),
      createdAt: at,
    })),
  });
  yield* db.conversationCard.create({
    data: {
      id: post.id,
      teamId,
      titleText: title,
      lastMessageAt: Array.lastNonEmpty(lines).at,
    },
  });

  return { postId: post.id, messageIds: Array.map(messages, ({ id }) => id) };
});

export interface DecisionFixture {
  readonly id?: string;
  readonly postId: string;
  readonly title: string;
  readonly summary: string;
  readonly at: Date;
  readonly participantIds?: ReadonlyArray<string>;
}

export const seedDecision = Effect.fn("test.detect.decision")(function* ({
  id = createId(),
  postId,
  title,
  summary,
  at,
  participantIds = [],
}: DecisionFixture) {
  const db = yield* PrismaService;

  const runId = createId();

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: runId, postId, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id,
      postId,
      sourceRunId: runId,
      titleText: title,
      summaryText: summary,
      document: textDocument(summary),
      createdAt: at,
      updatedAt: at,
      participants: {
        createMany: {
          data: Array.map(participantIds, (memberId, rank) => ({
            memberId,
            role: "contributor" as const,
            rank,
          })),
        },
      },
    },
  });
  yield* db.teamMessageBoardPost.update({ where: { id: postId }, data: { currentDecisionId: id } });

  return id;
});

export interface CallHitFixture {
  readonly circleId: string;
  readonly speakerMemberId: string | null;
  readonly score: number;
  readonly seq?: number;
}

export const callHit = ({ circleId, speakerMemberId, score, seq = 1 }: CallHitFixture) => ({
  id: `callturn_call-recall_${seq}`,
  circleIds: [circleId],
  kind: "turn",
  callId: "call-recall",
  postId: "call-recall-post",
  teamSlug: "call-recall-circle",
  title: "Weekly sync",
  text: "We moved the export job to the new queue last Tuesday.",
  speakerName: "Someone on the call",
  speakerMemberId,
  segmentSeq: seq,
  messageId: null,
  _rankingScore: score,
});

export interface OutsiderFixture {
  readonly name: string;
  readonly deactivated: boolean;
}

export const seedOutsider = Effect.fn("test.detect.outsider")(function* ({
  name,
  deactivated,
}: OutsiderFixture) {
  const db = yield* PrismaService;

  const userId = createId();
  const memberId = createId();

  yield* db.user.create({
    data: { id: userId, name, email: `${userId}@example.test`, emailVerified: true },
  });
  yield* db.member.create({
    data: { id: memberId, organizationId: REINTERSECT_ORG_ID, userId, role: "member", deactivated },
  });

  return memberId;
});
