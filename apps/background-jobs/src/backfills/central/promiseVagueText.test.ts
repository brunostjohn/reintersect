import type { DmModelRequest, DmModelResponse } from "#dmExtras/types";
import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, Redacted, Schema } from "effect";
import { DmTaskModel } from "#dmExtras/model";
import { linesAnswer } from "#dmExtras/promises/standaloneTestFixtures";
import { PromiseVagueTextBackfill } from "./promiseVagueText";

const CUTOFF = new Date("2026-10-20T00:00:00.000Z");
const BEFORE = new Date("2026-10-10T00:00:00.000Z");
const AFTER = new Date("2026-10-21T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };
const VAGUE = ["Add the status", "Reply to her"];

const testLayer = () =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    RedisTestLayer,
    AiObservabilityDisabled,
    OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
      Layer.provide(FetchHttpClient.layer),
    ),
  );

interface SeedPromise {
  readonly id: string;
  readonly text: string;
  readonly status?: "open" | "done";
  readonly createdAt?: Date;
}

const PROMISES: ReadonlyArray<SeedPromise> = [
  { id: "vague-open", text: "Add the status" },
  { id: "clear-open", text: "Send Fabia the venue shortlist" },
  { id: "vague-done", text: "Reply to her", status: "done" },
  { id: "vague-late", text: "Reply to her", createdAt: AFTER },
];

const seedPromises = Effect.flatMap(PrismaService, (db) =>
  Effect.forEach(PROMISES, ({ id, text, status = "open", createdAt = BEFORE }) =>
    db.memberPromise.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        ownerMemberId: BRUNO_MEMBER_ID,
        text,
        status,
        source: "circleChat",
        sourceKey: `circleChat:${id}:0`,
        teamId: ALL_HANDS_TEAM_ID,
        confidence: 0.9,
        extractorVersion: "test",
        createdAt,
        counterparts: { create: { memberId: FABIA_MEMBER_ID } },
      },
    }),
  ),
);

const vagueLinesIn = (prompt: string) =>
  Array.filterMap(Array.fromIterable(prompt.matchAll(/^(N\d+): (.+)$/gm)), ([, key, text]) =>
    Option.liftPredicate(key ?? "", () => Array.contains(VAGUE, text ?? "")),
  );

const readingModel = DmTaskModel.of({
  generate: <A, I extends Record<string, unknown>>({ prompt, schema }: DmModelRequest<A, I>) =>
    Effect.succeed<DmModelResponse<A>>({
      value: Schema.decodeUnknownOption(schema)(linesAnswer(prompt, vagueLinesIn(prompt))),
      costUsd: Option.some(0.001),
    }),
});

const processWorkspace = (scope: BackfillScope = EVERYWHERE) =>
  PromiseVagueTextBackfill.process({
    scope,
    cutoff: CUTOFF,
    parameters: {},
    target: {
      kind: "workspace",
      id: REINTERSECT_ORG_ID,
      workspaceIds: [REINTERSECT_ORG_ID],
      attributes: {},
    },
    checkpoint: null,
    itemId: createId(),
    runId: createId(),
  } satisfies ProcessBackfillOptions).pipe(
    Effect.provideService(DmTaskModel, readingModel),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
  );

const statuses = Effect.flatMap(PrismaService, (db) =>
  db.memberPromise.findMany({
    where: { id: { in: Array.map(PROMISES, ({ id }) => id) } },
    select: { id: true, status: true, statusChangedById: true },
    orderBy: { id: "asc" },
  }),
);

describe("PromiseVagueTextBackfill", () => {
  it.effect(
    "lists workspaces with an open promise made by the cutoff",
    () =>
      Effect.gen(function* () {
        yield* seedPromises;

        const page = yield* PromiseVagueTextBackfill.discover({
          scope: EVERYWHERE,
          cutoff: CUTOFF,
          cursor: null,
          parameters: {},
        });

        expect(Array.map(page.items, ({ id }) => id)).toContain(REINTERSECT_ORG_ID);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "drops open promises whose text leans on the chat and leaves the rest, once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPromises;

        const first = yield* processWorkspace();
        const rerun = yield* processWorkspace();

        expect(first).toEqual({ status: "succeeded", metrics: { read: 2, dropped: 1 } });
        expect(rerun).toEqual({ status: "succeeded", metrics: { read: 1, dropped: 0 } });
        expect(yield* statuses).toEqual([
          { id: "clear-open", status: "open", statusChangedById: null },
          { id: "vague-done", status: "done", statusChangedById: null },
          { id: "vague-late", status: "open", statusChangedById: null },
          { id: "vague-open", status: "dropped", statusChangedById: CIRCLE_AGENT_ACTOR_ID },
        ]);
        expect(
          yield* db.memberPromiseEvent.findMany({
            where: { promiseId: "vague-open" },
            select: { kind: true, via: true, byReintersect: true },
          }),
        ).toEqual([{ kind: "dropped", via: "backfill", byReintersect: true }]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedPromises;

        expect(
          yield* processWorkspace({ kind: "workspaces", workspaceIds: ["someone-else"] }),
        ).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
