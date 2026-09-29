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

const event = (seq: number, text: string) => ({
  seq,
  role: "person" as const,
  text,
  observedAt: new Date(OBSERVED_AT.getTime() + seq * 60_000),
});

const makeStubs = ({ repositoryId = Option.none<string>(), scheduleFails = false } = {}) => {
  const capture = vi.fn(() => Effect.void);
  const createMany = vi.fn(() => Effect.succeed({ count: 0 }));
  const upsert = vi.fn(() => Effect.succeed({ id: SESSION_ID }));
  const scheduleCodingSessionExtraction = vi.fn(() =>
    scheduleFails ? Effect.fail({ _tag: "AddJobError", message: "redis down" }) : Effect.void,
  );
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, USER),
    Layer.succeed(PrismaService, {
      agentCodingSession: { upsert },
      agentCodingSessionEvent: { createMany },
    } as never),
    Layer.succeed(MemoryRepositoryAccess, {
      repositoryIdByFullName: () => Effect.succeed(repositoryId),
      accessibleRepositoryIds: () =>
        Effect.succeed({ verified: new Set<string>(), degraded: false }),
    }),
    Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
    Layer.succeed(MemoryScheduling, { scheduleCodingSessionExtraction } as never),
  );

  return { capture, createMany, layer, scheduleCodingSessionExtraction, upsert };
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
      const { capture, createMany, layer, scheduleCodingSessionExtraction } = makeStubs({
        repositoryId: Option.some("repository-1"),
      });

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
      expect(scheduleCodingSessionExtraction).toHaveBeenCalledWith({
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
      const { capture, createMany, layer, scheduleCodingSessionExtraction, upsert } = makeStubs();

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
      expect(scheduleCodingSessionExtraction).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
    }),
  );
});
