import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Order, pipe, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { scanKeyset } from "#lib/jobs/keysetScan";
import { memoryExtrasOn } from "#memory/extrasFlag";
import {
  memberDay,
  membersDueForMorning,
  PENDING_INITIATION_LOOKBACK,
} from "#memory/initiations/limits";
import { InitiationScheduling } from "#memory/initiations/scheduling";
import { initiationCandidates } from "#memory/initiations/triggers";

const SCAN_JOB_ID = "scan-agent-initiations";

const SCAN_PAGE_SIZE = 500;

const PENDING_INITIATION_LIMIT = 500;

const newestDayFirst = Order.mapInput(
  Order.reverse(Order.string),
  ({ dayLocal }: { readonly dayLocal: string | null }) => dayLocal ?? "",
);

interface ScanWorkspaceOptions {
  readonly forceAllHours: boolean;
  readonly now: Date;
  readonly organizationId: string;
}

const scanWorkspace = Effect.fn("jobs.scanAgentInitiations.organization")(
  function* ({ forceAllHours, now, organizationId }: ScanWorkspaceOptions) {
    const db = yield* PrismaService;
    const initiationScheduling = yield* InitiationScheduling;

    const active = yield* db.member.findMany({
      select: { agentInitiationsEnabled: true, id: true, timeZone: true },
      where: { organizationId, deactivated: false },
    });
    const morning = forceAllHours ? active : membersDueForMorning({ members: active, now });

    if (morning.length === 0) return;

    const extrasOn = yield* memoryExtrasOn({ job: SCAN_JOB_ID, organizationId });

    if (!extrasOn) return;

    const candidates = yield* initiationCandidates({
      members: Array.filter(morning, ({ agentInitiationsEnabled }) => agentInitiationsEnabled),
      now,
      organizationId,
    });
    const days = candidates.map(({ dayLocal, memberId }) => ({ dayLocal, memberId }));

    yield* db.memberAgentInitiation
      .deleteMany({ where: { status: "pending", trigger: "work_fact_conflict", OR: days } })
      .pipe(Effect.when(() => days.length > 0));
    yield* db.memberAgentInitiation
      .createMany({
        data: candidates.map(({ dayLocal, memberId, memoryIds, trigger }) => ({
          organizationId,
          memberId,
          dayLocal,
          trigger,
          status: "pending" as const,
          memoryIds: [...memoryIds],
        })),
        skipDuplicates: true,
      })
      .pipe(Effect.when(() => candidates.length > 0));

    const lookback = new Date(now.getTime() - Duration.toMillis(PENDING_INITIATION_LOOKBACK));
    const pending = yield* db.memberAgentInitiation.findMany({
      select: { id: true, dayLocal: true, memberId: true, member: { select: { timeZone: true } } },
      take: PENDING_INITIATION_LIMIT,
      where: {
        organizationId,
        status: "pending",
        memberId: { in: Array.map(morning, ({ id }) => id) },
        dayLocal: { gte: memberDay({ now: lookback, timeZone: null }) },
      },
    });
    const due = pipe(
      pending,
      Array.filter(
        ({ dayLocal, member }) =>
          dayLocal !== null && dayLocal <= memberDay({ now, timeZone: member.timeZone }),
      ),
      Array.sortBy(newestDayFirst),
      Array.dedupeWith((left, right) => left.memberId === right.memberId),
    );

    yield* Effect.forEach(
      due,
      ({ id }) => initiationScheduling.scheduleInitiationOpen({ initiationId: id }),
      { concurrency: 1, discard: true },
    );
  },
  (effect, { organizationId }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Skipped a workspace during the agent initiation scan", {
          cause,
          organizationId,
        }),
      ),
    ),
);

export const ScanAgentInitiations = createJob({
  id: SCAN_JOB_ID,
  payload: Schema.Struct({
    forceAllHours: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
  concurrency: 1,
  run: Effect.fn("jobs.scanAgentInitiations")(function* ({ forceAllHours }) {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const organizations = yield* scanKeyset({
      cursorOf: ({ organizationId }) => organizationId,
      pageSize: SCAN_PAGE_SIZE,
      loadPage: (after: string | null) =>
        db.agentMemory.findMany({
          distinct: ["organizationId"],
          orderBy: { organizationId: "asc" },
          select: { organizationId: true },
          take: SCAN_PAGE_SIZE,
          where: after === null ? {} : { organizationId: { gt: after } },
        }),
    });

    yield* Effect.forEach(
      organizations.rows,
      ({ organizationId }) => scanWorkspace({ forceAllHours, now, organizationId }),
      { discard: true },
    );
  }),
});
