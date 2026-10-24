import type { JSONContent } from "@tiptap/core";
import type { IntegrationInsertOutput } from "#ai/tools/integrations/schemas";
import type {
  AgentActionStore,
  ClassifiedConnectionItem,
  FinishedActionOutcome,
  StartedConnectionItem,
} from "./ledgerTypes";
import type { CircleAgentActionRecord } from "./turnTypes";
import type { AgentWriteMember, AgentWriteTurn } from "./writeTypes";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  announceAttachedIntegrationBlock,
  blockDefinitionOf,
  installAnalyticsKind,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { getIntegrationBlocks, IntegrationBlockAttrsSchema } from "@reintersect/tiptap/isomorphic";
import {
  Array,
  Duration,
  Effect,
  Either,
  Match,
  Option,
  Predicate,
  pipe,
  Schedule,
  Schema,
} from "effect";
import { INTEGRATION_INSERT_TOOL_PREFIX } from "#ai/tools/integrations/toolKeys";
import { failedOutcome, failureCategoryOf } from "./actionClassification";
import { type RunToolOptions, runTool } from "./ledgerRun";
import { ReplyFooterEntry } from "./replyTypes";
import { INTEGRATION_BLOCK_FAILED_LINE, INTEGRATION_BLOCK_UNCONFIRMED_LINE } from "./reportCopy";

export const INTEGRATION_LEDGER_TOOLKIT = "integration";

export const INSERT_LIMIT_OUTPUT: IntegrationInsertOutput = {
  status: "failed",
  reason: "limit-reached",
};

const INSERT_TIMEOUT_OUTPUT: IntegrationInsertOutput = {
  status: "failed",
  reason: "unavailable",
};

const ATTACH_RETRY = Schedule.exponential(Duration.millis(200)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

const isTransientWriteError = (error: unknown) =>
  Predicate.isTagged(error, "PrismaConnectionError") ||
  Predicate.isTagged(error, "PrismaTransactionConflictError");

export const isIntegrationInsertTool = (name: string) =>
  name.startsWith(`${INTEGRATION_INSERT_TOOL_PREFIX}_`);

const InsertedResult = Schema.Struct({
  status: Schema.Literal("inserted"),
  block: Schema.Struct({ blockId: Schema.String }),
});

export const insertLedgerOutcome = (result: unknown): FinishedActionOutcome =>
  Option.match(Schema.decodeUnknownOption(InsertedResult)(result), {
    onNone: () => failedOutcome("rejected"),
    onSome: ({ block }) => ({
      status: "succeeded",
      targetUrl: Option.none(),
      targetRef: Option.some(block.blockId),
      failureCategory: Option.none(),
    }),
  });

export interface InsertLedgerCallOptions {
  readonly turnId: string;
  readonly toolName: string;
  readonly admit: (
    items: ReadonlyArray<ClassifiedConnectionItem>,
  ) => Effect.Effect<Option.Option<ReadonlyArray<StartedConnectionItem>>, unknown, PrismaService>;
  readonly onLimitReached: Effect.Effect<void>;
  readonly recordActionFinished: AgentActionStore["recordActionFinished"];
}

export const insertLedgerCall = ({
  turnId,
  toolName,
  admit,
  onLimitReached,
  recordActionFinished,
}: InsertLedgerCallOptions) =>
  Effect.fn("circleAgent.ledger.insertCall")(function* (call: RunToolOptions) {
    const admitted = yield* admit([
      { toolSlug: toolName, toolkit: INTEGRATION_LEDGER_TOOLKIT, effect: "write" },
    ]);

    if (Option.isNone(admitted)) {
      yield* onLimitReached;

      return Either.right<unknown>(INSERT_LIMIT_OUTPUT);
    }

    const outcome = yield* runTool(call);
    const finished = Either.match(outcome, {
      onRight: insertLedgerOutcome,
      onLeft: (error) =>
        Match.value(error).pipe(
          Match.tagsExhaustive({
            TimeoutException: () => failedOutcome("timeout"),
            LedgerToolCallError: ({ cause }) => failedOutcome(failureCategoryOf(cause)),
          }),
        ),
    });

    yield* Effect.forEach(
      admitted.value,
      ({ actionId }) => recordActionFinished({ actionId, ...finished }),
      { discard: true },
    ).pipe(
      Effect.catchAll((cause) =>
        Effect.logWarning("Could not finish a circle agent ledger action", { turnId, cause }),
      ),
    );

    return Either.match(outcome, {
      onRight: (result) => Either.right<unknown>(result),
      onLeft: (error) =>
        Match.value(error).pipe(
          Match.tagsExhaustive({
            TimeoutException: () => Either.right<unknown>(INSERT_TIMEOUT_OUTPUT),
            LedgerToolCallError: ({ cause }) => Either.left(cause),
          }),
        ),
    });
  });

const insertedBlockAttrs = Effect.fn("circleAgent.insertedBlockAttrs")(function* (
  blockId: string,
  organizationId: string,
) {
  const db = yield* PrismaService;

  const block = yield* db.integrationBlock.findFirst({
    where: { id: blockId, organizationId, removedAt: null },
    select: {
      id: true,
      appId: true,
      blockType: true,
      summary: true,
      install: { select: { version: { select: { manifest: true } } } },
    },
  });

  return pipe(
    Option.fromNullable(block),
    Option.flatMap(({ id, appId, blockType, summary, install }) =>
      Schema.decodeUnknownOption(IntegrationBlockAttrsSchema)({
        blockId: id,
        appId,
        blockType,
        summary,
        title: Option.match(blockDefinitionOf(install.version.manifest, blockType), {
          onNone: () => blockType,
          onSome: ({ title }) => title,
        }),
      }),
    ),
  );
});

export const integrationBlockReportEntry = (
  action: CircleAgentActionRecord,
  organizationId: string,
) =>
  Match.value(action.status).pipe(
    Match.when("succeeded", () =>
      Option.match(action.targetRef, {
        onNone: () => Effect.succeed(Option.none<ReplyFooterEntry>()),
        onSome: (blockId) =>
          insertedBlockAttrs(blockId, organizationId).pipe(
            Effect.map(Option.map((attrs) => ReplyFooterEntry.integrationBlock({ attrs }))),
            Effect.catchTag("PrismaConnectionError", () =>
              Effect.succeed(Option.none<ReplyFooterEntry>()),
            ),
          ),
      }),
    ),
    Match.when("failed", () =>
      Effect.succeedSome(ReplyFooterEntry.line({ text: INTEGRATION_BLOCK_FAILED_LINE })),
    ),
    Match.when("started", () =>
      Effect.succeedSome(ReplyFooterEntry.line({ text: INTEGRATION_BLOCK_UNCONFIRMED_LINE })),
    ),
    Match.exhaustive,
  );

export interface AttachReplyBlocksOptions {
  readonly content: JSONContent;
  readonly turn: Pick<AgentWriteTurn, "postId" | "agentReplyId">;
  readonly member: AgentWriteMember;
}

export const attachReplyIntegrationBlocks = Effect.fn("circleAgent.attachReplyIntegrationBlocks")(
  function* ({ content, turn, member }: AttachReplyBlocksOptions) {
    const blockIds = Array.map(getIntegrationBlocks(content), ({ blockId }) => blockId);

    if (!Array.isNonEmptyReadonlyArray(blockIds)) return;

    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const post = yield* db.teamMessageBoardPost.findUnique({
      where: { id: turn.postId },
      select: { teamId: true },
    });

    if (post === null) return;

    const pending = yield* db.integrationBlock.findMany({
      where: {
        id: { in: [...blockIds] },
        organizationId: member.orgId,
        teamId: post.teamId,
        createdByMemberId: member.memberId,
        postId: null,
        commentId: null,
        messageId: null,
        removedAt: null,
      },
      select: {
        id: true,
        appId: true,
        blockType: true,
        install: { select: { kind: true } },
        app: { select: { system: true } },
      },
    });
    const session = analytics.forSubject(member);

    yield* Effect.forEach(
      pending,
      ({ id, appId, blockType, install, app }) =>
        Effect.gen(function* () {
          const { count } = yield* db.integrationBlock.updateMany({
            where: { id, postId: null, commentId: null, messageId: null },
            data: { postId: turn.postId, commentId: turn.agentReplyId },
          });

          if (count === 0 || app.system) return;

          yield* announceAttachedIntegrationBlock(id).pipe(
            logAndIgnoreFailure({
              label: "Announcing an agent block failed",
              context: { blockId: id },
            }),
          );
          yield* session
            .capture("integration_block_inserted", {
              app_id: appId,
              block_id: id,
              block_type: blockType,
              install_kind: installAnalyticsKind(install.kind),
              source: "agent",
              host: "reply",
            })
            .pipe(
              logAndIgnoreFailure({
                label: "Could not capture an agent block insert",
                context: { blockId: id },
              }),
            );
        }),
      { discard: true },
    );
  },
  Effect.retry({ schedule: ATTACH_RETRY, while: isTransientWriteError }),
);

export interface AttachAgentBlocksOptions {
  readonly content: JSONContent;
  readonly organizationId: string;
  readonly teamId: string;
  readonly postId: Option.Option<string>;
  readonly messageId: string;
}

export const attachAgentBlocks = Effect.fn("circleAgent.attachAgentBlocks")(
  function* ({ content, organizationId, teamId, postId, messageId }: AttachAgentBlocksOptions) {
    const blockIds = Array.map(getIntegrationBlocks(content), ({ blockId }) => blockId);

    if (!Array.isNonEmptyReadonlyArray(blockIds)) return 0;

    const db = yield* PrismaService;

    const { count } = yield* db.integrationBlock.updateMany({
      where: {
        id: { in: [...blockIds] },
        organizationId,
        teamId,
        createdByMemberId: null,
        app: { system: true },
        postId: null,
        commentId: null,
        messageId: null,
        removedAt: null,
      },
      data: { postId: Option.getOrNull(postId), commentId: messageId },
    });

    yield* Effect.annotateCurrentSpan({
      "circle_agent.agent_blocks": blockIds.length,
      "circle_agent.agent_blocks_attached": count,
    });

    return count;
  },
  Effect.retry({ schedule: ATTACH_RETRY, while: isTransientWriteError }),
);
