import { describe, expect, it } from "@effect/vitest";
import { MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { MemoryScheduling } from "@reintersect/background-jobs/services";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Either, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  admittedCodingSessionEvents,
  IngestCodingSessionLive,
} from "#mcp/tools/ingestCodingSession";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const SESSION_ID = "session-1";
const TOKEN = "ghp_7Kq2mZr8XvA4nT1bY6cW0dE5fG9hJ3kL2m";
const SURVIVING_SECRET = "postgres://app:hunter2@db.internal:5432/app";
const OBSERVED_AT = new Date("2026-09-16T09:12:00.000Z");

const observedAtOf = (seq: number) => new Date(OBSERVED_AT.getTime() + seq * 60_000);

const event = (seq: number, text: string) => ({
  seq,
  role: "person" as const,
  text,
  observedAt: observedAtOf(seq),
});

interface StubOptions {
  readonly oldestPendingSeq?: number | null;
  readonly repositoryId?: Option.Option<string>;
  readonly scheduleFails?: boolean;
}

const makeStubs = ({
  oldestPendingSeq = 1,
  repositoryId = Option.none<string>(),
  scheduleFails = false,
}: StubOptions = {}) => {
  const capture = vi.fn(() => Effect.void);
  const createMany = vi.fn(() => Effect.succeed({ count: 0 }));
  const upsert = vi.fn(() => Effect.succeed({ id: SESSION_ID, extractedThroughSeq: 0 }));
  const findFirst = vi.fn(() =>
    Effect.succeed(
      oldestPendingSeq === null ? null : { observedAt: observedAtOf(oldestPendingSeq) },
    ),
  );
  const scheduleIngestedCodingSessionExtraction = vi.fn(() =>
    scheduleFails ? Effect.fail({ _tag: "AddJobError", message: "redis down" }) : Effect.void,
  );
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, USER),
    Layer.succeed(PrismaService, {
      agentCodingSession: { upsert },
      agentCodingSessionEvent: { createMany, findFirst },
    } as never),
    Layer.succeed(MemoryRepositoryAccess, {
      repositoryIdByFullName: () => Effect.succeed(repositoryId),
      accessibleRepositoryIds: () =>
        Effect.succeed({ verified: new Set<string>(), degraded: false }),
    }),
    Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
    Layer.succeed(MemoryScheduling, { scheduleIngestedCodingSessionExtraction } as never),
  );

  return {
    capture,
    createMany,
    findFirst,
    layer,
    scheduleIngestedCodingSessionExtraction,
    upsert,
  };
};

describe("admittedCodingSessionEvents", () => {
  it("keeps ordinary events and drops the ones a secret survives in", () => {
    const admitted = admittedCodingSessionEvents([
      event(1, "pnpm test fails without the dev stack."),
      event(2, `Use ${TOKEN} for the registry.`),
      event(3, `Point it at ${SURVIVING_SECRET} first.`),
      event(4, "DATABASE_PASSWORD=hunter2"),
    ]);

    expect(admitted.map(({ seq }) => seq)).toStrictEqual([1, 2]);
    expect(admitted[1]?.text).not.toContain(TOKEN);
  });
});

describe("IngestCodingSessionLive", () => {
  it.effect("stores the admitted events, schedules extraction and records the ingest", () =>
    Effect.gen(function* () {
      const { capture, createMany, findFirst, layer, scheduleIngestedCodingSessionExtraction } =
        makeStubs({ repositoryId: Option.some("repository-1") });

      const result = yield* IngestCodingSessionLive({
        host: "claudeCode",
        hostSessionId: "host-1",
        repository: "reintersect/reintersect",
        events: [event(1, "pnpm test fails."), event(2, `Point it at ${SURVIVING_SECRET}.`)],
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ sessionId: SESSION_ID });
      expect(createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skipDuplicates: true,
          data: [expect.objectContaining({ seq: 1, sessionId: SESSION_ID })],
        }),
      );
      expect(findFirst).toHaveBeenCalledWith({
        where: { sessionId: SESSION_ID, seq: { gt: 0 } },
        orderBy: { seq: "asc" },
        select: { observedAt: true },
      });
      expect(scheduleIngestedCodingSessionExtraction).toHaveBeenCalledWith({
        final: false,
        oldestPendingAt: observedAtOf(1),
        organizationId: USER.orgId,
        sessionId: SESSION_ID,
      });
      expect(capture).toHaveBeenCalledWith("coding_session_ingested", {
        $insert_id: `coding-session-ingested-${SESSION_ID}-${OBSERVED_AT.getTime() + 120_000}`,
        host: "claudeCode",
        event_count: 1,
        repository_id: "repository-1",
      });

      const secretsOnly = makeStubs();

      yield* IngestCodingSessionLive({
        host: "other",
        hostSessionId: "host-2",
        events: [event(1, `Point it at ${SURVIVING_SECRET}.`)],
      }).pipe(Effect.provide(secretsOnly.layer));

      expect(secretsOnly.createMany).not.toHaveBeenCalled();
      expect(secretsOnly.capture).toHaveBeenCalledWith(
        "coding_session_ingested",
        expect.objectContaining({ event_count: 0, repository_id: undefined }),
      );
    }),
  );

  it.effect("asks for a prompt extraction when the session ends or compacts", () =>
    Effect.gen(function* () {
      const { layer, scheduleIngestedCodingSessionExtraction } = makeStubs({ oldestPendingSeq: 2 });

      yield* IngestCodingSessionLive({
        host: "claudeCode",
        hostSessionId: "host-1",
        final: true,
        events: [event(2, "pnpm test fails."), event(3, "Run it through pnpm stack exec.")],
      }).pipe(Effect.provide(layer));

      expect(scheduleIngestedCodingSessionExtraction).toHaveBeenCalledWith({
        final: true,
        oldestPendingAt: observedAtOf(2),
        organizationId: USER.orgId,
        sessionId: SESSION_ID,
      });
    }),
  );

  it.effect("schedules nothing when every stored event is already extracted", () =>
    Effect.gen(function* () {
      const { capture, layer, scheduleIngestedCodingSessionExtraction } = makeStubs({
        oldestPendingSeq: null,
      });

      const result = yield* IngestCodingSessionLive({
        host: "claudeCode",
        hostSessionId: "host-1",
        final: true,
        events: [event(1, "pnpm test fails.")],
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ sessionId: SESSION_ID });
      expect(scheduleIngestedCodingSessionExtraction).not.toHaveBeenCalled();
      expect(capture).toHaveBeenCalledWith(
        "coding_session_ingested",
        expect.objectContaining({ event_count: 1 }),
      );
    }),
  );

  it.effect("keeps the events when the extraction job cannot be scheduled", () =>
    Effect.gen(function* () {
      const { createMany, layer } = makeStubs({ scheduleFails: true });

      const result = yield* IngestCodingSessionLive({
        host: "cursor",
        hostSessionId: "host-1",
        events: [event(1, "pnpm test fails.")],
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ sessionId: SESSION_ID });
      expect(createMany).toHaveBeenCalled();
    }),
  );

  it.effect("rejects a changed authenticated scope before persisting captured events", () =>
    Effect.gen(function* () {
      const { capture, createMany, layer, scheduleIngestedCodingSessionExtraction, upsert } =
        makeStubs();

      const result = yield* Effect.either(
        IngestCodingSessionLive({
          host: "claudeCode",
          hostSessionId: "host-1",
          scopeKey: "old-org:old-member",
          events: [event(1, "pnpm test fails.")],
        }).pipe(Effect.provide(layer)),
      );

      expect(Either.isLeft(result)).toBe(true);
      if (Either.isLeft(result)) {
        expect(result.left).toMatchObject({ _tag: "CodingSessionScopeChanged" });
      }
      expect(upsert).not.toHaveBeenCalled();
      expect(createMany).not.toHaveBeenCalled();
      expect(scheduleIngestedCodingSessionExtraction).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
    }),
  );
});
