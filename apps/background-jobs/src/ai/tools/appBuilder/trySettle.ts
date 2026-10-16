import type { TryAppPreviewBlock } from "@reintersect/database/agentTranscript";
import type { AppInvocationAnswer } from "@reintersect/effect/services";
import type { AppBuilderUser, PreparedTry, TryRefusal, TrySettlement, TryTarget } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  AppInteractiveDeliveryError,
  claimAppInvocation,
  createAppInvocation,
  deferAppInvocation,
  failAppInvocation,
  IntegrationBlockUi,
  insertIntegrationBlock,
  isAppFailureAnswer,
  mintAppInvocationToken,
  recordAppInvocationAnswer,
} from "@reintersect/effect/services";
import { Data, Effect, Either, Fiber, Match, Option, Schema } from "effect";
import {
  deliveryRefusal,
  issueFindings,
  portableFindings,
  renderFinding,
  storedFailureOf,
} from "./tryFindings";
import { answerText } from "./tryText";

export const TrySettlements = Data.taggedEnum<TrySettlement>();

interface SettleOptions {
  readonly invocationId: string;
  readonly user: AppBuilderUser;
  readonly target: TryTarget;
}

const failTry = Effect.fn("ai.appBuilder.failTry")(function* (
  invocationId: string,
  refusal: TryRefusal,
) {
  yield* failAppInvocation({
    invocationId,
    reason: storedFailureOf(refusal.reason),
    message: Option.getOrNull(refusal.message),
  });

  return TrySettlements.Failed(refusal);
});

interface InsertedTryBlock {
  readonly block: TryAppPreviewBlock;
  readonly findings: TryRefusal["findings"];
}

type TryBlockInsert = Either.Either<InsertedTryBlock, TryRefusal>;

const blockRefused = (refusal: TryRefusal): TryBlockInsert => Either.left(refusal);

const invalidBlock = (message: string, findings: TryRefusal["findings"]) =>
  Effect.succeed(
    blockRefused({ reason: "invalid-answer", message: Option.some(message), findings }),
  );

const insertAnswerBlock = Effect.fn("ai.appBuilder.insertTryBlock")(function* (
  { user, target }: Omit<SettleOptions, "invocationId">,
  { type, props }: NonNullable<AppInvocationAnswer["block"]>,
) {
  const ui = yield* IntegrationBlockUi;

  return yield* insertIntegrationBlock({
    organizationId: user.orgId,
    installId: target.installId,
    blockType: type,
    props,
    teamId: null,
    target: {},
    creatorMemberId: Option.some(user.memberId),
    insertSource: "Playground",
    requireInsertable: false,
  }).pipe(
    Effect.map(
      (inserted): TryBlockInsert =>
        Either.right({
          block: {
            blockId: inserted.id,
            appId: inserted.appId,
            blockType: inserted.blockType,
            title: inserted.title,
            summary: inserted.summary,
            text: ui.text(inserted.tree),
          },
          findings: portableFindings(inserted.tree),
        }),
    ),
    Effect.catchTags({
      IntegrationBlockRenderInvalidError: ({ path, message }) =>
        invalidBlock("The answer's block didn't render.", renderFinding(path, message)),
      IntegrationBlockPropsInvalidError: ({ issues }) =>
        invalidBlock("The answer's block props are invalid.", issueFindings(issues)),
      IntegrationBlockStateInvalidError: ({ issues }) =>
        invalidBlock("The answer's block state is invalid.", issueFindings(issues)),
      IntegrationBlockTypeUnknownError: ({ blockType }) =>
        invalidBlock(
          `The answer's block type "${blockType}" isn't in the app's manifest.`,
          renderFinding(["block", "type"], "Unknown block type"),
        ),
      IntegrationBlockInstallNotFoundError: () =>
        Effect.succeed(
          blockRefused({ reason: "not-installed", message: Option.none(), findings: [] }),
        ),
    }),
    Effect.catchIf(Schema.is(AppInteractiveDeliveryError), (error) =>
      Effect.succeed(blockRefused(deliveryRefusal(error))),
    ),
  );
});

interface SettleAnswerOptions extends SettleOptions {
  readonly answer: AppInvocationAnswer;
}

const settleAnswer = Effect.fn("ai.appBuilder.settleTryAnswer")(function* ({
  invocationId,
  user,
  target,
  answer,
}: SettleAnswerOptions) {
  const db = yield* PrismaService;

  if (isAppFailureAnswer(answer)) {
    return yield* failTry(invocationId, {
      reason: "app-error",
      message: Option.map(Option.fromNullable(answer.notice), ({ text }) => text),
      findings: [],
    });
  }

  const inserted = yield* Effect.transposeMapOption(Option.fromNullable(answer.block), (block) =>
    insertAnswerBlock({ user, target }, block),
  );
  const refused = Option.flatMap(inserted, Either.getLeft);

  if (Option.isSome(refused)) return yield* failTry(invocationId, refused.value);

  const placed = Option.flatMap(inserted, Either.getRight);
  const claimed = yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* claimAppInvocation(invocationId);
        yield* Effect.transposeMapOption(placed, ({ block }) =>
          db.integrationBlock.updateMany({
            where: { id: block.blockId, postId: null, commentId: null, messageId: null },
            data: { invocationId },
          }),
        );
        yield* recordAppInvocationAnswer({
          invocationId,
          visibility: "Private",
          notice: answer.notice,
          result: {},
        });
      }),
    )
    .pipe(
      Effect.as(true),
      Effect.catchTag("AppInvocationNotFoundError", () => Effect.succeed(false)),
    );

  if (!claimed) {
    return TrySettlements.Failed({
      reason: "timeout",
      message: Option.some("The run ended before the app's answer was recorded."),
      findings: [],
    });
  }

  return TrySettlements.Answered({
    visibility: answer.visibility,
    text: answerText(answer.content),
    notice: Option.fromNullable(answer.notice),
    block: Option.map(placed, ({ block }) => block),
    findings: Option.match(placed, { onNone: () => [], onSome: ({ findings }) => findings }),
    streaming: answer.streaming === true,
    open: answer.streaming === true,
    updates: [],
  });
});

export interface DispatchTryOptions {
  readonly user: AppBuilderUser;
  readonly target: TryTarget;
  readonly prepared: PreparedTry;
}

export const dispatchTry = Effect.fn("ai.appBuilder.dispatchTry")(
  function* ({ user, target, prepared }: DispatchTryOptions) {
    const { token, tokenHash } = yield* mintAppInvocationToken;
    const { id: invocationId } = yield* createAppInvocation({
      data: {
        ...prepared.columns,
        appId: target.appId,
        installId: target.installId,
        organizationId: user.orgId,
        invokerMemberId: user.memberId,
        teamId: null,
        partnerMemberId: null,
      },
      tokenHash,
    });

    const delivered = yield* prepared
      .deliver({ invocationId, interactionToken: token })
      .pipe(Effect.either);
    const settlement = yield* Either.match(delivered, {
      onLeft: (error) => failTry(invocationId, deliveryRefusal(error)),
      onRight: (reply) =>
        Match.value(reply).pipe(
          Match.tagsExhaustive({
            Deferred: ({ visibility, streaming }) =>
              deferAppInvocation({ invocationId, visibility: "Private" }).pipe(
                Effect.as(TrySettlements.Deferred({ visibility, streaming })),
              ),
            Completed: ({ result }) => settleAnswer({ invocationId, user, target, answer: result }),
          }),
        ),
    });

    return { invocationId, settlement };
  },
  (effect) => effect.pipe(Effect.forkDaemon, Effect.flatMap(Fiber.join)),
);
