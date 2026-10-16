import type { IntegrationActionFailureReason, IntegrationActionOutput } from "./schemas";
import type { IntegrationActionRequest, IntegrationTurnUser } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  assertBlockAudience,
  authorizeIntegrationBlock,
  dispatchFailureReason,
  dispatchIntegrationBlockAction,
  IntegrationBlockUi,
  loadIntegrationBlock,
  toBlockJson,
} from "@reintersect/effect/services";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Array, Effect, Option } from "effect";
import { ActionRefChoice, chooseActionRef } from "./actionRefs";
import { liveIntegrationBlockText } from "./blockTexts";

interface FailedOptions {
  readonly blockId: string;
  readonly reason: IntegrationActionFailureReason;
  readonly offered?: ReadonlyArray<Readonly<Record<string, unknown>>>;
}

const failed = ({ blockId, reason, offered }: FailedOptions): IntegrationActionOutput => ({
  status: "failed",
  blockId,
  reason,
  ...(offered === undefined ? {} : { offered }),
});

const failureReasonOf = (error: { readonly _tag: string }): IntegrationActionFailureReason =>
  error._tag === "IntegrationBlockInputInvalidError"
    ? "invalid-input"
    : dispatchFailureReason(error);

export interface InvokeIntegrationActionOptions {
  readonly user: IntegrationTurnUser;
  readonly installId: string;
  readonly blockType: string;
  readonly action: string;
  readonly request: IntegrationActionRequest;
}

export const invokeIntegrationAction = Effect.fn("ai.integrations.invokeAction")(function* ({
  user,
  installId,
  blockType,
  action,
  request,
}: InvokeIntegrationActionOptions) {
  const db = yield* PrismaService;
  const ui = yield* IntegrationBlockUi;

  const { blockId } = request;

  yield* Effect.annotateCurrentSpan({ "integration_block.id": blockId, "app.action": action });

  const block = yield* db.integrationBlock
    .findFirst({
      where: { id: blockId, organizationId: user.orgId, installId, blockType },
      select: { id: true, teamId: true, revision: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(block)) return failed({ blockId, reason: "not-found" });

  const access = yield* loadIntegrationBlock(blockId).pipe(
    Effect.flatMap((loaded) =>
      Effect.map(authorizeIntegrationBlock(loaded, user), (viewer) =>
        Option.some({ loaded, viewer }),
      ),
    ),
    Effect.catchTags({
      IntegrationBlockNotFoundError: () => Effect.succeedNone,
      IntegrationBlockForbiddenError: () => Effect.succeedNone,
    }),
  );

  if (Option.isNone(access)) return failed({ blockId, reason: "forbidden" });

  const { teamId, revision } = block.value;
  const stored = yield* db.integrationBlockActionRef.findMany({
    where: { blockId, revision, name: action },
    orderBy: { ref: "asc" },
    select: { ref: true, args: true },
  });
  const refs = yield* Effect.filter(stored, ({ ref }) =>
    assertBlockAudience({
      block: access.value.loaded,
      viewer: access.value.viewer,
      contains: (tree) => Array.contains(ui.actionRefs(tree), ref),
    }).pipe(
      Effect.as(true),
      Effect.catchTags({
        IntegrationBlockForbiddenError: () => Effect.succeed(false),
        IntegrationBlockStaleError: () => Effect.succeed(false),
      }),
    ),
  );

  return yield* ActionRefChoice.$match(chooseActionRef(refs, Option.fromNullable(request.args)), {
    NotOffered: ({ offered }) =>
      Effect.succeed(failed({ blockId, reason: "not-offered", offered })),
    Ambiguous: ({ offered }) => Effect.succeed(failed({ blockId, reason: "ambiguous", offered })),
    Chosen: ({ ref }) =>
      Effect.gen(function* () {
        yield* Effect.transposeMapOption(
          Option.fromNullable(teamId),
          assertCircleWritableViaPrisma,
        );

        const input = yield* Effect.transposeMapOption(
          Option.fromNullable(request.input),
          toBlockJson,
        );
        const outcome = yield* dispatchIntegrationBlockAction({
          blockId,
          revision,
          ref,
          input,
          actor: user,
          actorKind: "agent",
        });
        const text = yield* liveIntegrationBlockText(blockId, user).pipe(Effect.option);

        return {
          status: "completed",
          blockId,
          ...(outcome.notice === undefined ? {} : { notice: outcome.notice }),
          ...(outcome.fieldErrors === undefined ? {} : { fieldErrors: outcome.fieldErrors }),
          ...(outcome.openUrl === undefined ? {} : { openUrl: outcome.openUrl }),
          ...Option.match(text, { onNone: () => ({}), onSome: (live) => ({ text: live }) }),
        } satisfies IntegrationActionOutput;
      }).pipe(
        Effect.catchAll((error) =>
          Effect.logInfo("An agent block action was rejected", {
            blockId,
            reason: error._tag,
          }).pipe(Effect.as(failed({ blockId, reason: failureReasonOf(error) }))),
        ),
      ),
  });
});
