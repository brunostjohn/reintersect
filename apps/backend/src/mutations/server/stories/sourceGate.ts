import type { SessionCtx } from "@reintersect/zero/helpers";
import type { StoryAddableSourceKind } from "@reintersect/zero/mutations";
import {
  gateOfCodingSession,
  loadAgentChatGates,
  loadCallGates,
  loadConversationGates,
  type UnitGate,
} from "@reintersect/background-jobs/stories/access";
import {
  agentConversationAccessibleBy,
  PrismaService,
  teamAccessibleBy,
} from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { gateColumns } from "@reintersect/zero/helpers";
import { STORY_SOURCE_UNAVAILABLE_MESSAGE } from "@reintersect/zero/mutations";
import { Clock, Effect, HashMap, Match, Option } from "effect";

interface SourceTargetLookup {
  readonly ctx: SessionCtx;
  readonly targetId: string;
}

const conversationGate = Effect.fn("stories.sourceGate.conversation")(function* ({
  ctx,
  targetId,
}: SourceTargetLookup) {
  const db = yield* PrismaService;

  const readable = yield* db.teamMessageBoardPost.count({
    where: { id: targetId, team: teamAccessibleBy(ctx) },
  });

  if (readable === 0) return Option.none<UnitGate>();

  const gates = yield* loadConversationGates({ organizationId: ctx.orgId, ids: [targetId] });

  return HashMap.get(gates, targetId);
});

const decisionGate = Effect.fn("stories.sourceGate.decision")(function* ({
  ctx,
  targetId,
}: SourceTargetLookup) {
  const db = yield* PrismaService;

  const decision = yield* db.teamMessageBoardPostDecision.findFirst({
    where: { id: targetId, post: { team: teamAccessibleBy(ctx) } },
    select: { postId: true },
  });

  return yield* Option.match(Option.fromNullable(decision), {
    onNone: () => Effect.succeed(Option.none<UnitGate>()),
    onSome: ({ postId }) =>
      loadConversationGates({ organizationId: ctx.orgId, ids: [postId] }).pipe(
        Effect.map((gates) => HashMap.get(gates, postId)),
      ),
  });
});

const callGate = Effect.fn("stories.sourceGate.call")(function* ({
  ctx,
  targetId,
}: SourceTargetLookup) {
  const db = yield* PrismaService;

  const readable = yield* db.call.count({
    where: {
      id: targetId,
      organizationId: ctx.orgId,
      OR: [
        { team: teamAccessibleBy(ctx) },
        { dmMemberAId: ctx.memberId },
        { dmMemberBId: ctx.memberId },
      ],
    },
  });

  if (readable === 0) return Option.none<UnitGate>();

  const gates = yield* loadCallGates({ organizationId: ctx.orgId, ids: [targetId] });

  return HashMap.get(gates, targetId);
});

const agentChatGate = Effect.fn("stories.sourceGate.agentChat")(function* ({
  ctx,
  targetId,
}: SourceTargetLookup) {
  const db = yield* PrismaService;

  const readable = yield* db.memberAgentConversation.count({
    where: { id: targetId, organizationId: ctx.orgId, AND: [agentConversationAccessibleBy(ctx)] },
  });

  if (readable === 0) return Option.none<UnitGate>();

  const gates = yield* loadAgentChatGates({ organizationId: ctx.orgId, ids: [targetId] });

  return HashMap.get(gates, targetId);
});

const codingSessionGate = Effect.fn("stories.sourceGate.codingSession")(function* ({
  ctx,
  targetId,
}: SourceTargetLookup) {
  const db = yield* PrismaService;

  const session = yield* db.agentCodingSession.findFirst({
    where: { id: targetId, organizationId: ctx.orgId, memberId: ctx.memberId },
    select: { memberId: true },
  });

  return Option.map(Option.fromNullable(session), gateOfCodingSession);
});

interface TargetGateOptions extends SourceTargetLookup {
  readonly kind: StoryAddableSourceKind;
}

const targetGate = ({ kind, ...lookup }: TargetGateOptions) =>
  Match.value(kind).pipe(
    Match.when("conversation", () => conversationGate(lookup)),
    Match.when("decision", () => decisionGate(lookup)),
    Match.when("call", () => callGate(lookup)),
    Match.when("agentChat", () => agentChatGate(lookup)),
    Match.when("codingSession", () => codingSessionGate(lookup)),
    Match.exhaustive,
  );

export interface RefreshSourceGateOptions extends TargetGateOptions {
  readonly sourceId: string;
}

export const refreshSourceGate = Effect.fn("stories.sourceGate.refresh")(function* ({
  sourceId,
  ...target
}: RefreshSourceGateOptions) {
  const tx = yield* TransactionService;

  const found = yield* targetGate(target);
  const gate = yield* Option.match(found, {
    onNone: () =>
      Effect.fail(new NotAllowedException({ message: STORY_SOURCE_UNAVAILABLE_MESSAGE })),
    onSome: Effect.succeed,
  });
  const columns = gateColumns(Option.getOrNull(gate));
  const source = yield* tx
    .run(builder.storySource.where("id", "=", sourceId).one())
    .pipe(Effect.andThen(Option.fromNullable));
  const now = yield* Clock.currentTimeMillis;

  yield* tx.mutate.storySource
    .update({ id: sourceId, ...columns, updatedAt: now })
    .pipe(Effect.when(() => source.gateKey !== columns.gateKey));

  return { source, gateKey: columns.gateKey };
});
