import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { ToolSet } from "ai";
import type { CircleAgentLiveRun } from "./contextTypes";
import type { CircleAgentWriteLedgerService, FinishedActionOutcome } from "./ledgerTypes";
import { Tool, Toolkit } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { effectToolkitToAiSdkToolset, InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { ServerZero } from "@reintersect/zero/server";
import { Context, Effect, Option, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { deliverSteer } from "#circleChat/runSteer/deliver";
import { loadSteerMessage, loadSteerTarget } from "#circleChat/runSteer/load";
import { runSteerNoteText } from "./copy";
import { CircleAgentWriteLedger } from "./ledgerTypes";
import { allowsWrite, circleAgentModeTraits } from "./modes";
import { MAX_CIRCLE_WRITES } from "./writeLedger";

export interface SteerRunTurn {
  readonly liveRun: CircleAgentLiveRun;
  readonly sourceMessageId: string;
}

export interface SteerRunOfferOptions {
  readonly trigger: CircleAgentTrigger;
  readonly liveRun: Option.Option<CircleAgentLiveRun>;
  readonly sourceMessageId: Option.Option<string>;
}

export const steerRunOffer = ({ trigger, liveRun, sourceMessageId }: SteerRunOfferOptions) =>
  Option.filter(Option.all({ liveRun, sourceMessageId }), (): boolean =>
    allowsWrite(circleAgentModeTraits(trigger), "steer"),
  ).pipe(Option.map((turn): SteerRunTurn => turn));

export class CircleAgentSteerTurn extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentSteerTurn",
)<CircleAgentSteerTurn, SteerRunTurn>() {}

const STEER_LIMIT_MESSAGE = `You can pass a message on to the run ${MAX_CIRCLE_WRITES.steer} time per turn, and this turn already did, so nothing more was sent.`;

const STEER_ENDED_MESSAGE =
  "The run already finished, so nothing was passed on. Say so in your reply; Reintersect reports on the run in this conversation when it ends.";

const STEER_UNSUPPORTED_MESSAGE =
  "This run can't take new messages while it works, so nothing was passed on. Say so plainly and suggest writing to the run directly.";

export const SteerRun = Tool.make("SteerRun", {
  description:
    "Pass the message that started this turn on to the run working in this conversation, with who wrote it, so the run takes it into account before its next step. Use it when someone asks you to tell the run something, to change, correct or redirect its work, or to stop or skip part of it. Only the person who started the run can ask it for new or destructive actions; a teammate's message reaches it as input. Then end with Reply and say in one line what you passed on.",
  parameters: {},
  success: Schema.Struct({
    shared: Schema.Literal(true).annotations({
      description: "The message is queued for the run's next step.",
    }),
    note: Schema.String.annotations({
      description: "One line saying what happens next, to use in your reply.",
    }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [
    PrismaService,
    ServerZero,
    AnalyticsService,
    RedisClientService,
    CircleAgentSteerTurn,
    CircleAgentWriteLedger,
  ],
})
  .annotate(Tool.Title, "Steer run")
  .annotate(InvocationStatus, {
    invoking: "Passing this on to the run",
    invoked: "Passed this on to the run",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const refused = (message: string) => new ToolExecutionFailedError({ guidance: message, message });

const steerOutcome = (shared: boolean): FinishedActionOutcome => ({
  status: shared ? "succeeded" : "failed",
  targetUrl: Option.none(),
  targetRef: Option.none(),
  failureCategory: shared ? Option.none() : Option.some("rejected"),
});

const steerRun = Effect.gen(function* () {
  const ledger = yield* CircleAgentWriteLedger;
  const { liveRun, sourceMessageId } = yield* CircleAgentSteerTurn;

  const admitted = yield* withSafeToolFailure(
    ledger.admit({ kind: "steer", toolName: SteerRun.name }),
  );

  if (Option.isNone(admitted)) return yield* refused(STEER_LIMIT_MESSAGE);

  const target = yield* withSafeToolFailure(loadSteerTarget(liveRun.runId));
  const message = yield* withSafeToolFailure(loadSteerMessage(sourceMessageId));
  const delivered = yield* Effect.transposeMapOption(Option.all({ target, message }), (found) =>
    withSafeToolFailure(deliverSteer({ ...found, via: "asked" })),
  );
  const forwarded = Option.flatMap(delivered, ({ forwarded: sent }) =>
    sent._tag === "Forwarded" ? Option.some(sent) : Option.none(),
  );

  yield* ledger.finish({
    actionId: admitted.value,
    outcome: steerOutcome(Option.isSome(forwarded)),
  });
  yield* Effect.annotateCurrentSpan({ "circle_agent.steered": Option.isSome(forwarded) });

  if (Option.exists(delivered, ({ forwarded: sent }) => sent._tag === "Unsupported")) {
    return yield* refused(STEER_UNSUPPORTED_MESSAGE);
  }

  return yield* Option.match(Option.all({ forwarded, message }), {
    onNone: () => Effect.fail(refused(STEER_ENDED_MESSAGE)),
    onSome: ({ forwarded: sent, message: request }) =>
      Effect.succeed({
        shared: true as const,
        note: runSteerNoteText({
          task: liveRun.task,
          link: liveRun.link,
          teammate: Option.liftPredicate(request.authorName, () => !sent.fromOwner),
        }),
      }),
  });
}).pipe(Effect.withSpan("circleAgent.SteerRunLive"));

export const SteerRunLive = () => steerRun;

export const SteerRunToolkit = Toolkit.make(SteerRun);

export const SteerRunToolkitLive = SteerRunToolkit.toLayer(
  Effect.succeed({ SteerRun: SteerRunLive } satisfies Toolkit.HandlersFrom<
    (typeof SteerRunToolkit)["tools"]
  >),
);

type SteerRunToolkitTools = (typeof SteerRunToolkit)["tools"];

export type SteerRunToolServices = Exclude<
  Tool.Requirements<SteerRunToolkitTools[keyof SteerRunToolkitTools]>,
  CircleAgentSteerTurn | CircleAgentWriteLedger
>;

export interface MakeSteerRunToolsOptions {
  readonly turn: SteerRunTurn;
  readonly ledger: CircleAgentWriteLedgerService;
}

export const makeSteerRunTools = Effect.fn("circleAgent.makeSteerRunTools")(function* ({
  turn,
  ledger,
}: MakeSteerRunToolsOptions) {
  const runtime = yield* Effect.runtime<SteerRunToolServices>();

  const tools: ToolSet = yield* effectToolkitToAiSdkToolset({
    toolkit: SteerRunToolkit,
    runtime,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(CircleAgentSteerTurn, turn),
        Effect.provideService(CircleAgentWriteLedger, ledger),
      ),
  }).pipe(Effect.provide(SteerRunToolkitLive));

  return tools;
});
