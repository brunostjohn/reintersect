import type {
  AppInvocationAnswer,
  IntegrationBlockJsonObject,
  LoadedIntegrationBlock,
  PreparedIntegrationBlockRender,
} from "@reintersect/effect/services";
import type { UpdatableInvocation } from "./types";
import { isDeepStrictEqual } from "node:util";
import { PrismaService } from "@reintersect/database";
import {
  AppInteractiveDeliveries,
  AppInvocationBlockMismatchError,
  assertBlockProps,
  assertBlockState,
  assertOpen,
  assetOwnerOf,
  blockDataOf,
  commitBlockChanges,
  INTEGRATION_BLOCK_SELECT,
  prepareBlockRender,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";

type AnswerBlock = NonNullable<AppInvocationAnswer["block"]>;

export interface AnswerBlockChange {
  readonly block: LoadedIntegrationBlock;
  readonly props: IntegrationBlockJsonObject;
  readonly state: IntegrationBlockJsonObject;
  readonly prepared: PreparedIntegrationBlockRender;
}

const answerBlockOf = Effect.fn("appInvocations.answerBlock")(function* (
  invocation: UpdatableInvocation,
) {
  const db = yield* PrismaService;

  const hosts = [
    { invocationId: invocation.id },
    ...Option.toArray(
      Option.map(Option.fromNullable(invocation.resultCommentId), (commentId) => ({ commentId })),
    ),
    ...Option.toArray(
      Option.map(Option.fromNullable(invocation.resultMessageId), (messageId) => ({ messageId })),
    ),
  ];
  const block = yield* db.integrationBlock.findFirst({
    where: { installId: invocation.installId, OR: hosts },
    orderBy: { createdAt: "asc" },
    select: INTEGRATION_BLOCK_SELECT,
  });

  return Option.fromNullable(block);
});

export interface MatchedAnswerBlock {
  readonly block: LoadedIntegrationBlock;
  readonly requested: AnswerBlock;
}

export const matchAnswerBlock = Effect.fn("appInvocations.matchAnswerBlock")(function* (
  invocation: UpdatableInvocation,
  requested: Option.Option<AnswerBlock>,
) {
  if (Option.isNone(requested)) return Option.none<MatchedAnswerBlock>();

  const existing = yield* answerBlockOf(invocation);
  const block = yield* Option.match(
    Option.filter(existing, ({ blockType }) => blockType === requested.value.type),
    {
      onNone: () =>
        Effect.fail(new AppInvocationBlockMismatchError({ invocationId: invocation.id })),
      onSome: Effect.succeed,
    },
  );

  return Option.some<MatchedAnswerBlock>({ block, requested: requested.value }).pipe(
    Option.filter(() => block.removedAt === null),
  );
});

export const rederiveAnswerBlock = Effect.fn("appInvocations.rederiveBlock")(function* ({
  block,
  requested,
}: MatchedAnswerBlock) {
  const deliveries = yield* AppInteractiveDeliveries;

  yield* assertOpen(block);

  const current = yield* blockDataOf(block);

  if (isDeepStrictEqual(current.props, requested.props)) return Option.none<AnswerBlockChange>();

  yield* assertBlockProps(current.definition, requested.props);

  const creator = Option.fromNullable(block.createdByMemberId);
  const { result } = yield* deliveries.blockInsert({
    installId: block.installId,
    actorMemberId: Option.getOrUndefined(creator),
    data: {
      type: block.blockType,
      props: requested.props,
      target: {
        ...(block.teamId === null ? {} : { circleId: block.teamId }),
        ...(block.postId === null ? {} : { conversationId: block.postId }),
      },
    },
  });

  yield* assertBlockState(current.definition, result.state);

  const prepared = yield* prepareBlockRender({
    blockId: block.id,
    organizationId: block.organizationId,
    definition: current.definition,
    rendered: result,
    creatorMemberId: creator,
    assetOwnerMemberId: assetOwnerOf(block.install, creator),
  });

  return Option.some<AnswerBlockChange>({
    block,
    props: requested.props,
    state: result.state,
    prepared,
  });
});

export const commitAnswerBlockChange = Effect.fn("appInvocations.commitBlockChange")(function* ({
  block,
  props,
  state,
  prepared,
}: AnswerBlockChange) {
  const db = yield* PrismaService;

  yield* commitBlockChanges(block, {
    state: Option.some(state),
    prepared: Option.some(prepared),
    final: Option.none(),
  });
  yield* db.integrationBlockData.update({ where: { blockId: block.id }, data: { props } });
});
