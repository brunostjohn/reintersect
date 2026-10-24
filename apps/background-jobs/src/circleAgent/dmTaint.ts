import type { LedgerTaintGate } from "./ledgerTypes";
import { PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, Ref } from "effect";
import { ReplyDelivery, resolveReplyDelivery } from "#circleAgent/dmReach/index";
import { CreateRoutine } from "#circleAgent/notepad/createRoutine";
import { CreateWatch } from "#circleAgent/notepad/createWatch";
import { NOTE_TOOL_NAMES } from "#circleAgent/notepad/tools";
import { StartChat, StartDecision, StartRun } from "./outcomeToolkit";
import { PinToCircle } from "./pinToCircle";
import { SCHEDULE_CALL_TOOL_NAME } from "./scheduleCallTool";
import { ScheduleCheckBack } from "./scheduleCheckBack";
import { MEMORY_WRITE_TOOL_NAMES } from "./toolkitTools";

export const DM_TAINTED_TOOL_NAMES = Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
  [StartRun.name, StartChat.name, StartDecision.name, SCHEDULE_CALL_TOOL_NAME],
  MEMORY_WRITE_TOOL_NAMES,
  NOTE_TOOL_NAMES,
  [CreateRoutine.name, CreateWatch.name],
  [PinToCircle.name, ScheduleCheckBack.name],
]);

export const dmTaintRefusal = (askerName: string) =>
  `You read a private conversation with someone outside this circle, so anything you do now stays private. Reply to ${askerName} instead.`;

export interface MakeDmTaintGateOptions {
  readonly turnId: string;
  readonly circleId: string;
  readonly askerMemberId: string;
  readonly toolNames: ReadonlyArray<string>;
}

const askerDisplayName = Effect.fn("circleAgent.dmTaint.askerName")(function* (memberId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUnique({
    where: { id: memberId },
    select: { user: { select: { firstName: true, lastName: true, name: true } } },
  });

  return userDisplayName(member?.user);
});

export const makeDmTaintGate = Effect.fn("circleAgent.dmTaint.makeGate")(function* ({
  turnId,
  circleId,
  askerMemberId,
  toolNames,
}: MakeDmTaintGateOptions) {
  const services = yield* Effect.context<PrismaService>();

  const refused = yield* Ref.make(Option.none<string>());
  const detect = Effect.gen(function* () {
    const delivery = yield* resolveReplyDelivery({ turnId, circleId, askerMemberId });

    if (ReplyDelivery.$is("Public")(delivery)) return Option.none<string>();

    const refusal = Option.some(dmTaintRefusal(yield* askerDisplayName(askerMemberId)));

    yield* Ref.set(refused, refusal);
    yield* Effect.annotateCurrentSpan({
      "circle_agent.turn_id": turnId,
      "circle_agent.dm_tainted": true,
      "circle_agent.dm_outside_participants": delivery.outsideMemberIds.length,
    });

    return refusal;
  });

  return {
    toolNames: Array.dedupe(Array.appendAll(DM_TAINTED_TOOL_NAMES, toolNames)),
    refusal: Ref.get(refused).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => detect,
          onSome: (known) => Effect.succeed(Option.some(known)),
        }),
      ),
      Effect.provide(services),
    ),
  } satisfies LedgerTaintGate;
});
