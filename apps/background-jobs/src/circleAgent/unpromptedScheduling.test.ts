import type { ScheduleUnpromptedTurnOptions } from "./unpromptedTypes";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  PrismaConnectionError,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Cause, ConfigProvider, Effect, Exit, Layer, Option, Ref } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { seedConnectedCircle } from "#testFixtures/connectedCircles";
import {
  CircleAgentUnpromptedSchedulingLive,
  unpromptedTurnAvailable,
} from "./unpromptedScheduling";
import {
  CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID,
  CircleAgentUnpromptedScheduling,
  UnpromptedAnchor,
  unpromptedJobKey,
} from "./unpromptedTypes";

const TEST_TIMEOUT = { timeout: 60_000 };

const OPTIONS: ScheduleUnpromptedTurnOptions = {
  organizationId: REINTERSECT_ORG_ID,
  circleId: ALL_HANDS_TEAM_ID,
  sourceKey: "watch-1-hit-1",
  anchor: UnpromptedAnchor.NewMessage({ teamId: ALL_HANDS_TEAM_ID }),
  origin: { _tag: "Watch", watchId: "watch-1", hitIds: ["hit-1"] },
  connectionMemberId: Option.none(),
};

const KEY = unpromptedJobKey(OPTIONS);

interface AddedJob {
  readonly jobId: string;
  readonly idempotencyKey: string | undefined;
}

const fakeJobs = (retained: ReadonlyArray<string>, added: Ref.Ref<ReadonlyArray<AddedJob>>) =>
  Layer.succeed(
    BackgroundJobs,
    Object.assign(
      (jobId: string, request: { readonly idempotencyKey?: string }) =>
        Ref.update(added, Array.append({ jobId, idempotencyKey: request.idempotencyKey })),
      {
        getQueue: () =>
          Effect.succeed({
            getJob: (id: string) =>
              Promise.resolve(Array.contains(retained, id) ? { id } : undefined),
          }),
      },
    ) as never,
  );

const usablePool = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceModelPoolStatus.create({
    data: { organizationId: REINTERSECT_ORG_ID, claudeUsable: true, codexUsable: false },
  });
});

interface ScheduleOptions {
  readonly retained?: ReadonlyArray<string>;
  readonly setup?: Effect.Effect<void, unknown, PrismaService>;
  readonly proactive?: string;
}

const schedule = ({ retained = [], setup = usablePool, proactive = "true" }: ScheduleOptions) =>
  Effect.gen(function* () {
    const added = yield* Ref.make<ReadonlyArray<AddedJob>>([]);

    yield* setup;

    const outcome = yield* Effect.gen(function* () {
      const scheduling = yield* CircleAgentUnpromptedScheduling;

      return yield* scheduling.schedule(OPTIONS);
    }).pipe(
      Effect.provide(
        CircleAgentUnpromptedSchedulingLive.pipe(
          Layer.provide(fakeJobs(retained, added)),
          Layer.provide(Layer.succeed(PrismaService, yield* PrismaService)),
        ),
      ),
      Effect.withConfigProvider(
        ConfigProvider.fromMap(new Map([["CIRCLE_AGENT_PROACTIVE", proactive]])),
      ),
    );

    return { outcome, added: yield* Ref.get(added) };
  }).pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("CircleAgentUnpromptedSchedulingLive", () => {
  it.effect(
    "schedules the unprompted turn under its own key namespace",
    () =>
      Effect.gen(function* () {
        const { outcome, added } = yield* schedule({});

        expect(outcome).toBe("scheduled");
        expect(KEY).toBe("circle-agent-watch-watch-1-hit-1");
        expect(added).toStrictEqual([
          { jobId: CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID, idempotencyKey: KEY },
        ]);
      }),
    TEST_TIMEOUT,
  );

  it.effect(
    "reports a duplicate when the job is still retained",
    () =>
      Effect.gen(function* () {
        const { outcome, added } = yield* schedule({
          retained: [`${CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID}-${KEY}`],
        });

        expect(outcome).toBe("duplicate");
        expect(added).toStrictEqual([]);
      }),
    TEST_TIMEOUT,
  );

  it.effect(
    "is unavailable when the kill switch is off",
    () =>
      Effect.gen(function* () {
        const { outcome, added } = yield* schedule({ proactive: "false" });

        expect(outcome).toBe("unavailable");
        expect(added).toStrictEqual([]);
      }),
    TEST_TIMEOUT,
  );

  it.effect(
    "is unavailable in an external circle",
    () =>
      Effect.gen(function* () {
        const { outcome } = yield* schedule({
          setup: Effect.gen(function* () {
            const db = yield* PrismaService;

            yield* usablePool;
            yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { external: true } });
          }),
        });

        expect(outcome).toBe("unavailable");
      }),
    TEST_TIMEOUT,
  );

  it.effect(
    "is unavailable in a connected circle",
    () =>
      Effect.gen(function* () {
        const { outcome } = yield* schedule({
          setup: Effect.gen(function* () {
            yield* usablePool;
            yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);
          }),
        });

        expect(outcome).toBe("unavailable");
      }),
    TEST_TIMEOUT,
  );

  it.effect(
    "is unavailable when the workspace has no usable subscription",
    () =>
      Effect.gen(function* () {
        const missing = yield* schedule({ setup: Effect.void });
        const unusable = yield* schedule({
          setup: Effect.gen(function* () {
            const db = yield* PrismaService;

            yield* db.workspaceModelPoolStatus.create({
              data: { organizationId: REINTERSECT_ORG_ID, claudeUsable: false, codexUsable: false },
            });
          }),
        });

        expect(missing.outcome).toBe("unavailable");
        expect(unusable.outcome).toBe("unavailable");
      }),
    TEST_TIMEOUT,
  );
});

const failingTeams = (findFirst: () => Effect.Effect<never, PrismaConnectionError>) =>
  Layer.succeed(PrismaService, { team: { findFirst } } as never);

describe("unpromptedTurnAvailable", () => {
  it.effect("reads a lost database connection as unavailable", () =>
    Effect.gen(function* () {
      const available = yield* unpromptedTurnAvailable(OPTIONS).pipe(
        Effect.provide(
          failingTeams(() =>
            Effect.fail(
              new PrismaConnectionError({
                cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
                  code: "P2024",
                  clientVersion: "7",
                }),
                operation: "findFirst",
                model: "Team",
              }),
            ),
          ),
        ),
      );

      expect(available).toBe(false);
    }),
  );

  it.effect("lets a defect through instead of reading it as unavailable", () =>
    Effect.gen(function* () {
      const exit = yield* unpromptedTurnAvailable(OPTIONS).pipe(
        Effect.provide(failingTeams(() => Effect.die("invariant broken"))),
        Effect.exit,
      );

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
    }),
  );
});
