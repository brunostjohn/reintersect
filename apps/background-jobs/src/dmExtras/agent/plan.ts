import type { CircleAgentChoice } from "#circleAgent/outcomeTools";
import { ConversationType, PrismaService } from "@reintersect/database";
import { ConversationTypeSchema } from "@reintersect/effect/schema";
import { Array, Effect, Match, Option, Schema } from "effect";
import { directRunAgentUnavailableLine } from "./copy.ts";
import { DM_RUN_AGENTS } from "./runGate.ts";

export const DmAgentPlanSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("answer"), message: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("notice"), text: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("run"),
    acknowledgement: Schema.String,
    brief: Schema.String,
    agent: ConversationTypeSchema,
    handoff: Schema.Boolean,
  }),
  Schema.Struct({ kind: Schema.Literal("react"), key: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("call"),
    message: Schema.String,
    call: Schema.Struct({
      callId: Schema.String,
      title: Schema.NullOr(Schema.String),
      scheduledFor: Schema.Number,
      durationMinutes: Schema.Number,
      timeZone: Schema.String,
    }),
  }),
);

export type DmAgentPlan = typeof DmAgentPlanSchema.Type;

export const storedDmPlan = (stored: unknown) =>
  Option.flatMap(Option.fromNullable(stored), Schema.decodeUnknownOption(DmAgentPlanSchema));

interface PersistDmPlanOptions {
  readonly turnId: string;
  readonly plan: DmAgentPlan;
}

export const persistDmPlan = Effect.fn("dmExtras.agent.persistPlan")(function* ({
  turnId,
  plan,
}: PersistDmPlanOptions) {
  const db = yield* PrismaService;

  const encoded = yield* Schema.encode(DmAgentPlanSchema)(plan).pipe(Effect.orDie);
  const { count } = yield* db.dmAgentTurn.updateMany({
    where: { id: turnId, status: { in: ["pending", "acting"] } },
    data: { plan: encoded, status: "acting" },
  });

  yield* Effect.annotateCurrentSpan({
    "dm_agent.turn_id": turnId,
    "dm_agent.plan": plan.kind,
    "dm_agent.plan_persisted": count === 1,
  });

  return count === 1;
});

interface RunPlanOptions {
  readonly acknowledgement: string;
  readonly brief: string;
  readonly agent: ConversationType;
}

const runPlan = ({ acknowledgement, brief, agent }: RunPlanOptions): DmAgentPlan => {
  const run = { kind: "run" as const, acknowledgement, brief, agent, handoff: false };

  return Match.value(agent).pipe(
    Match.when(ConversationType.reintersect, () => run),
    Match.orElse((named) =>
      Array.contains(DM_RUN_AGENTS, named)
        ? run
        : { kind: "notice" as const, text: directRunAgentUnavailableLine(named) },
    ),
  );
};

const chosenPlan = (choice: CircleAgentChoice) =>
  Match.value(choice).pipe(
    Match.tag("Reply", ({ message }) => Option.some<DmAgentPlan>({ kind: "answer", message })),
    Match.tag("React", ({ key }) => Option.some<DmAgentPlan>({ kind: "react", key })),
    Match.tag("StartRun", (run) => Option.some(runPlan(run))),
    Match.tag("ScheduleCall", ({ message, call }) =>
      Option.some<DmAgentPlan>({
        kind: "call",
        message,
        call: {
          callId: call.callId,
          title: call.title,
          scheduledFor: call.scheduledFor,
          durationMinutes: call.durationMinutes,
          timeZone: call.timeZone,
        },
      }),
    ),
    Match.orElse(() => Option.none<DmAgentPlan>()),
  );

export interface PlanDmTurnOptions {
  readonly choice: Option.Option<CircleAgentChoice>;
  readonly changed: boolean;
  readonly request: string;
}

export const planDmTurn = ({ choice, changed, request }: PlanDmTurnOptions) =>
  Option.orElse(Option.flatMap(choice, chosenPlan), () =>
    changed
      ? Option.none<DmAgentPlan>()
      : Option.some<DmAgentPlan>({
          kind: "run",
          acknowledgement: "",
          brief: request,
          agent: ConversationType.reintersect,
          handoff: true,
        }),
  );
