import type {
  ExecutableTool,
  InferToolContext,
  InferToolInput,
  Tool,
  ToolExecutionOptions,
} from "@ai-sdk/provider-utils";
import type { PrismaService } from "@reintersect/database";
import type { AgentToolApprovalStatus } from "@reintersect/database/generatedClient";
import type { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import type { ToolSet } from "ai";
import type { ToolApprovalRequestedOutput, ToolApprovalSummary, ToolApprovalTurn } from "./types";
import { executeTool } from "@ai-sdk/provider-utils";
import {
  Data,
  Effect,
  identity,
  Option,
  Predicate,
  pipe,
  Record,
  type Runtime,
  Schema,
  Stream,
} from "effect";
import { constTrue } from "effect/Function";
import { scheduleAgentAttention } from "#notifications/agentAttentionRequests";
import { refusedOutputOf } from "./refusals";
import { openToolApproval } from "./store";
import { ToolApprovalRefusedOutput } from "./types";
import { awaitToolApprovalDecision } from "./wait";

const TOOL_APPROVAL = Symbol.for("@reintersect/background-jobs/ai/toolApproval");

type ToolApprovalServices = PrismaService | RedisClientService | AnalyticsService;

type ToModelOutput = NonNullable<Tool["toModelOutput"]>;

export type ToolApprovalDescriber<INPUT> = (
  input: INPUT,
) => Effect.Effect<ToolApprovalSummary, unknown, PrismaService>;

interface ToolApprovalGateContext {
  readonly turn: ToolApprovalTurn;
  readonly runtime: Runtime.Runtime<ToolApprovalServices>;
}

class ToolApprovalRequirement extends Data.Class<{
  readonly gated: (gate: ToolApprovalGateContext, toolName: string) => Tool;
}> {}

class ToolApprovalAbortedError extends Schema.TaggedError<ToolApprovalAbortedError>()(
  "ToolApprovalAbortedError",
  { message: Schema.String },
) {}

export class ToolApprovalGateMissingError extends Schema.TaggedError<ToolApprovalGateMissingError>()(
  "ToolApprovalGateMissingError",
  { message: Schema.String },
) {}

const isRequirement = Schema.is(Schema.instanceOf(ToolApprovalRequirement));

const isRefused = Schema.is(ToolApprovalRefusedOutput);

const refused = (approvalId: string, status: AgentToolApprovalStatus) =>
  Stream.make<Array<unknown>>(refusedOutputOf(approvalId, status));

export const abortedBy = (signal: AbortSignal | undefined) =>
  Option.match(Option.fromNullable(signal), {
    onNone: () => Effect.never,
    onSome: (abortSignal) =>
      Effect.async<never, ToolApprovalAbortedError>((resume) => {
        const onAbort = () =>
          resume(Effect.fail(new ToolApprovalAbortedError({ message: "The agent turn stopped." })));

        abortSignal.addEventListener("abort", onAbort, { once: true });

        if (abortSignal.aborted) onAbort();

        return Effect.sync(() => abortSignal.removeEventListener("abort", onAbort));
      }),
  });

export type ToolApprovalCondition<INPUT> = (input: INPUT) => boolean;

interface GateToolOptions<TOOL extends Tool> {
  readonly tool: ExecutableTool<TOOL>;
  readonly describe: ToolApprovalDescriber<InferToolInput<TOOL>>;
  readonly gate: ToolApprovalGateContext;
  readonly toolName: string;
}

interface GatedToolOptions<TOOL extends Tool> extends GateToolOptions<TOOL> {
  readonly when: ToolApprovalCondition<InferToolInput<TOOL>>;
}

interface GatedExecutionOptions<TOOL extends Tool> extends GateToolOptions<TOOL> {
  readonly input: InferToolInput<TOOL>;
  readonly options: ToolExecutionOptions<InferToolContext<TOOL>>;
}

const gatedExecution = <TOOL extends Tool>({
  tool,
  describe,
  gate,
  toolName,
  input,
  options,
}: GatedExecutionOptions<TOOL>) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const summary = yield* describe(input);
      const { approval, waitable } = yield* openToolApproval({
        turn: gate.turn,
        toolCallId: options.toolCallId,
        toolName,
        input,
        summary,
      });

      if (!waitable) return refused(approval.id, approval.status);

      yield* scheduleAgentAttention({
        conversationId: gate.turn.conversationId,
        approvalId: approval.id,
        idempotencyKey: `approval-${approval.id}`,
      });

      const decided = awaitToolApprovalDecision({ turn: gate.turn, approval }).pipe(
        Effect.map((status) =>
          status === "Approved"
            ? Stream.fromAsyncIterable(executeTool<TOOL>({ tool, input, options }), identity).pipe(
                Stream.map(({ output }): unknown => output),
              )
            : refused(approval.id, status),
        ),
      );

      return Stream.concat(
        Stream.make<Array<unknown>>({
          ...summary,
          status: "approval-requested",
          approvalId: approval.id,
          expiresAt: approval.expiresAt.getTime(),
        } satisfies ToolApprovalRequestedOutput),
        Stream.unwrap(decided),
      );
    }),
  ).pipe(
    Stream.interruptWhen(abortedBy(options.abortSignal)),
    Stream.withSpan("ai.toolApproval.execute", { attributes: { toolName } }),
  );

const refusalModelOutput = (toModelOutput: Tool["toModelOutput"]) =>
  Option.match(Option.fromNullable(toModelOutput), {
    onNone: () => ({}),
    onSome: (convert) => ({
      toModelOutput: (options: Parameters<ToModelOutput>[0]) =>
        isRefused(options.output)
          ? { type: "text" as const, value: options.output.message }
          : convert(options),
    }),
  });

const gateTool = <TOOL extends Tool>({
  tool,
  describe,
  gate,
  toolName,
  when,
}: GatedToolOptions<TOOL>) => ({
  ...tool,
  ...refusalModelOutput(tool.toModelOutput),
  execute: (input: InferToolInput<TOOL>, options: ToolExecutionOptions<InferToolContext<TOOL>>) =>
    when(input)
      ? gatedExecution({ tool, describe, gate, toolName, input, options }).pipe(
          Stream.toAsyncIterableRuntime(gate.runtime),
        )
      : tool.execute(input, options),
});

export interface RequireToolApprovalOptions<TOOL extends Tool> {
  readonly tool: ExecutableTool<TOOL>;
  readonly describe: ToolApprovalDescriber<InferToolInput<TOOL>>;
  readonly when?: ToolApprovalCondition<InferToolInput<TOOL>>;
}

export const requireToolApproval = <TOOL extends Tool>({
  tool,
  describe,
  when = constTrue,
}: RequireToolApprovalOptions<TOOL>) => ({
  ...tool,
  execute: (input: InferToolInput<TOOL>, options: ToolExecutionOptions<InferToolContext<TOOL>>) =>
    when(input)
      ? Promise.reject(
          new ToolApprovalGateMissingError({
            message:
              "This action needs the member's approval, and no approval step was set up, so it did not run.",
          }),
        )
      : tool.execute(input, options),
  [TOOL_APPROVAL]: new ToolApprovalRequirement({
    gated: (gate, toolName) => gateTool({ tool, describe, gate, toolName, when }),
  }),
});

const requirementOf = (candidate: unknown) =>
  pipe(
    Option.liftPredicate(candidate, Predicate.hasProperty(TOOL_APPROVAL)),
    Option.map((declared) => declared[TOOL_APPROVAL]),
    Option.filter(isRequirement),
  );

export const makeToolApprovalGate = Effect.fn("ai.toolApproval.makeGate")(function* (
  turn: ToolApprovalTurn,
) {
  const runtime = yield* Effect.runtime<ToolApprovalServices>();

  const gate = { turn, runtime };

  return {
    apply: <TOOLS extends ToolSet>(tools: TOOLS): TOOLS => ({
      ...tools,
      ...Record.filterMap(tools, (candidate, toolName) =>
        Option.map(requirementOf(candidate), ({ gated }) => gated(gate, toolName)),
      ),
    }),
  };
});
