import type { IntegrationInsertFailureReason, IntegrationInsertOutput } from "./schemas";
import type { IntegrationInsertHost, IntegrationInsertRequest, IntegrationTurnUser } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  dispatchFailureReason,
  IntegrationBlockTargetNotFoundError,
  IntegrationBlockUi,
  insertIntegrationBlock,
  toBlockJson,
} from "@reintersect/effect/services";
import { BlockUiEnvelopeSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Array, Effect, Option, Schema } from "effect";

const INSERT_ISSUES_LIMIT = 10;

interface WritableCircleOptions {
  readonly circleId: string;
  readonly user: IntegrationTurnUser;
}

const writableCircle = Effect.fn("ai.integrations.writableCircle")(function* ({
  circleId,
  user,
}: WritableCircleOptions) {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember.findFirst({
    where: {
      teamId: circleId,
      memberId: user.memberId,
      disabled: false,
      team: { orgId: user.orgId },
      member: { deactivated: false },
    },
    select: { id: true },
  });

  if (membership === null)
    return yield* new IntegrationBlockTargetNotFoundError({ target: "circle" });

  yield* assertCircleWritableViaPrisma(circleId);

  return circleId;
});

const failed = (
  reason: IntegrationInsertFailureReason,
  issues?: ReadonlyArray<string>,
): IntegrationInsertOutput => ({
  status: "failed",
  reason,
  ...(issues === undefined ? {} : { issues }),
});

export interface InsertAgentBlockOptions {
  readonly user: IntegrationTurnUser;
  readonly installId: string;
  readonly blockType: string;
  readonly host: IntegrationInsertHost;
  readonly request: IntegrationInsertRequest;
}

const requestedTarget = (host: IntegrationInsertHost, request: IntegrationInsertRequest) =>
  host.kind === "reply"
    ? Option.some({ circleId: host.circleId, conversationId: Option.some(host.conversationId) })
    : Option.map(Option.fromNullable(request.circleId), (circleId) => ({
        circleId,
        conversationId: Option.none<string>(),
      }));

export const insertAgentBlock = Effect.fn("ai.integrations.insertBlock")(function* ({
  user,
  installId,
  blockType,
  host,
  request,
}: InsertAgentBlockOptions) {
  const ui = yield* IntegrationBlockUi;

  return yield* Effect.gen(function* () {
    const target = yield* Effect.transposeMapOption(requestedTarget(host, request), (requested) =>
      Effect.as(writableCircle({ circleId: requested.circleId, user }), requested),
    );
    const circleId = Option.map(target, (resolved) => resolved.circleId);
    const inserted = yield* insertIntegrationBlock({
      organizationId: user.orgId,
      installId,
      blockType,
      props: yield* toBlockJson(request.props),
      teamId: Option.getOrNull(circleId),
      target: Option.match(target, {
        onNone: () => ({}),
        onSome: (resolved) => ({
          circleId: resolved.circleId,
          ...Option.match(resolved.conversationId, {
            onNone: () => ({}),
            onSome: (conversationId) => ({ conversationId }),
          }),
        }),
      }),
      creatorMemberId: Option.some(user.memberId),
      insertSource: "Agent",
      requireInsertable: true,
    });

    return Option.match(Schema.decodeUnknownOption(BlockUiEnvelopeSchema)(inserted.tree), {
      onNone: () => failed("failed"),
      onSome: (tree): IntegrationInsertOutput => ({
        status: "inserted",
        block: {
          blockId: inserted.id,
          appId: inserted.appId,
          blockType: inserted.blockType,
          title: inserted.title,
          summary: inserted.summary,
        },
        revision: inserted.revision,
        ...Option.match(circleId, { onNone: () => ({}), onSome: (id) => ({ circleId: id }) }),
        tree,
        text: ui.text(inserted.tree),
      }),
    });
  }).pipe(
    Effect.catchTags({
      IntegrationBlockPropsInvalidError: ({ issues }) =>
        Effect.succeed(
          failed(
            "invalid-props",
            Array.map(Array.take(issues, INSERT_ISSUES_LIMIT), ({ message }) => message),
          ),
        ),
      IntegrationBlockTargetNotFoundError: () => Effect.succeed(failed("circle-not-found")),
      ConnectCircleReadOnlyError: () => Effect.succeed(failed("read-only-circle")),
      IntegrationBlockTypeUnknownError: () => Effect.succeed(failed("unavailable")),
      IntegrationBlockInstallNotFoundError: () => Effect.succeed(failed("unavailable")),
    }),
    Effect.catchAll((error) =>
      Effect.logWarning("An agent block insert failed", { installId, reason: error._tag }).pipe(
        Effect.as(
          failed(dispatchFailureReason(error) === "unavailable" ? "unavailable" : "failed"),
        ),
      ),
    ),
  );
});
