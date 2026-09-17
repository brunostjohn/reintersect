import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { consolidationState, markConsolidated, memoriesChangedSince } from "./workspaceState";

const MEMORY_BASE_MS = Date.UTC(2026, 1, 1, 9);
const MEMORY_STEP_MS = 60_000;
const CONSOLIDATED_AT = new Date("2026-09-17T22:45:00.000Z");
const AFTER_EVERY_MEMORY = new Date(MEMORY_BASE_MS + 8 * MEMORY_STEP_MS);
const BETWEEN_RECORD_AND_SUPERSEDE = new Date(MEMORY_BASE_MS + 5.5 * MEMORY_STEP_MS);

const workspaceProfile = (organizationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryScopeProfile.findUniqueOrThrow({
      where: {
        organizationId_scopeKey: {
          organizationId,
          scopeKey: `workspace:${organizationId}`,
        },
      },
      select: { consolidatedAt: true, scopeKind: true },
    }),
  );

describe("consolidationState", () => {
  it.effect(
    "reports no pass yet for a workspace that has never been consolidated",
    () =>
      Effect.gen(function* () {
        expect(yield* consolidationState(REINTERSECT_ORG_ID)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "reads back the time the last pass was marked",
    () =>
      Effect.gen(function* () {
        yield* markConsolidated({ at: CONSOLIDATED_AT, organizationId: REINTERSECT_ORG_ID });

        expect(yield* consolidationState(REINTERSECT_ORG_ID)).toStrictEqual(
          Option.some(CONSOLIDATED_AT),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("markConsolidated", () => {
  it.effect(
    "creates the workspace profile row when the workspace has none",
    () =>
      Effect.gen(function* () {
        yield* markConsolidated({ at: CONSOLIDATED_AT, organizationId: SANDBOX_ORG_ID });

        expect(yield* workspaceProfile(SANDBOX_ORG_ID)).toStrictEqual({
          consolidatedAt: CONSOLIDATED_AT,
          scopeKind: "workspace",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the existing profile row and moves its consolidation time",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* markConsolidated({ at: CONSOLIDATED_AT, organizationId: REINTERSECT_ORG_ID });

        const profiles = yield* db.agentMemoryScopeProfile.count({
          where: { organizationId: REINTERSECT_ORG_ID, scopeKind: "workspace" },
        });
        const profile = yield* workspaceProfile(REINTERSECT_ORG_ID);

        expect(profiles).toBe(1);
        expect(profile.consolidatedAt).toStrictEqual(CONSOLIDATED_AT);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("memoriesChangedSince", () => {
  it.effect(
    "sees the memories recorded since the beginning of time",
    () =>
      Effect.gen(function* () {
        expect(
          yield* memoriesChangedSince({
            organizationId: REINTERSECT_ORG_ID,
            since: new Date(0),
          }),
        ).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "sees a memory that was superseded after the last pass",
    () =>
      Effect.gen(function* () {
        expect(
          yield* memoriesChangedSince({
            organizationId: REINTERSECT_ORG_ID,
            since: BETWEEN_RECORD_AND_SUPERSEDE,
          }),
        ).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "reports nothing to do when no memory moved since the last pass",
    () =>
      Effect.gen(function* () {
        expect(
          yield* memoriesChangedSince({
            organizationId: REINTERSECT_ORG_ID,
            since: AFTER_EVERY_MEMORY,
          }),
        ).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never reports another workspace's memories",
    () =>
      Effect.gen(function* () {
        expect(
          yield* memoriesChangedSince({ organizationId: SANDBOX_ORG_ID, since: new Date(0) }),
        ).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
