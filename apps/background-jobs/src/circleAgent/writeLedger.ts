import type { PrismaService } from "@reintersect/database";
import type {
  AdmitCircleWriteOptions,
  CircleAgentWriteLedgerService,
  FinishCircleWriteOptions,
  LedgerCircleWriteKind,
} from "./ledgerTypes";
import type { CommittedStartedActionId } from "./turnTypes";
import { Array, Effect, Option } from "effect";
import { listActions, recordActionFinished, recordActionStarted } from "./turnState";

export const MAX_CIRCLE_WRITES: Readonly<Record<LedgerCircleWriteKind, number>> = {
  bookmark: 3,
  checkBack: 1,
  note: 3,
  routine: 2,
  watch: 2,
  steer: 1,
  status: 3,
};

export const makeCircleAgentWriteLedger = Effect.fn("circleAgent.makeWriteLedger")(function* (
  turnId: string,
) {
  const services = yield* Effect.context<PrismaService>();

  const admission = yield* Effect.makeSemaphore(1);

  const admitNext = ({ kind, toolName }: AdmitCircleWriteOptions) =>
    Effect.gen(function* () {
      const actions = yield* listActions(turnId);
      const taken = Array.filter(actions, (action) => action.kind === kind).length;

      if (taken >= MAX_CIRCLE_WRITES[kind]) return Option.none<CommittedStartedActionId>();

      const actionId = yield* recordActionStarted({
        turnId,
        kind,
        effect: "write",
        toolkit: null,
        toolName,
      });

      return Option.some(actionId);
    });

  const admit = (options: AdmitCircleWriteOptions) =>
    admission
      .withPermits(1)(admitNext(options))
      .pipe(
        Effect.tap((admitted) =>
          Effect.annotateCurrentSpan({
            "circle_agent.turn_id": turnId,
            "circle_agent.write_kind": options.kind,
            "circle_agent.admitted": Option.isSome(admitted),
          }),
        ),
        Effect.provide(services),
      );

  const finish = ({ actionId, outcome }: FinishCircleWriteOptions) =>
    recordActionFinished({ actionId, ...outcome }).pipe(
      Effect.asVoid,
      Effect.catchAll((cause) =>
        Effect.logWarning("Could not finish a circle agent ledger action", { turnId, cause }),
      ),
      Effect.provide(services),
    );

  return { admit, finish } satisfies CircleAgentWriteLedgerService;
});
