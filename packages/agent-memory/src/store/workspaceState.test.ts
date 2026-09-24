import type { MemoryKind } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import {
  consolidationState,
  knowHowSourcesChangedSince,
  markConsolidated,
  memberKnowHowFacts,
  memoriesChangedSince,
  putKnowHow,
} from "./workspaceState";

const MEMORY_BASE_MS = Date.UTC(2026, 1, 1, 9);
const MEMORY_STEP_MS = 60_000;
const CONSOLIDATED_AT = new Date("2026-09-17T22:45:00.000Z");
const AFTER_EVERY_MEMORY = new Date(MEMORY_BASE_MS + 8 * MEMORY_STEP_MS);
const BETWEEN_RECORD_AND_SUPERSEDE = new Date(MEMORY_BASE_MS + 5.5 * MEMORY_STEP_MS);
const KNOW_HOW_GENERATED_AT = new Date("2026-09-18T03:00:00.000Z");
const BEFORE_THE_KNOW_HOW_FACTS = new Date("2026-03-01T08:00:00.000Z");
const BETWEEN_SOURCE_AND_SUPERSEDE = new Date("2026-03-01T10:15:00.000Z");
const AFTER_THE_SHARED_SOURCES = new Date("2026-03-01T11:30:00.000Z");
const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;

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

interface KnowHowFixture {
  readonly aboutMemberId?: string;
  readonly createdAt: Date;
  readonly id: string;
  readonly kind: MemoryKind;
  readonly person?: boolean;
  readonly supersededAt?: Date;
  readonly text: string;
}

const recordMemberMemory = ({
  aboutMemberId,
  createdAt,
  id,
  kind,
  person,
  supersededAt,
  text,
}: KnowHowFixture) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "member",
        scopeKey: MEMBER_SCOPE_KEY,
        memberId: BRUNO_MEMBER_ID,
        kind,
        text,
        contentHash: id,
        aboutMemberId: aboutMemberId ?? null,
        supersededAt: supersededAt ?? null,
        createdAt,
        updatedAt: createdAt,
        entities:
          person === true
            ? {
                create: {
                  organizationId: REINTERSECT_ORG_ID,
                  scopeKey: MEMBER_SCOPE_KEY,
                  name: "Ana Ferreira",
                  normalizedName: "ana ferreira",
                  type: "person",
                },
              }
            : undefined,
      },
    }),
  );

const KNOW_HOW_FIXTURES: ReadonlyArray<KnowHowFixture> = [
  {
    createdAt: new Date("2026-03-01T09:00:00.000Z"),
    id: "knowhow-knowledge",
    kind: "knowledge",
    text: "The billing service deploys from the release branch.",
  },
  {
    createdAt: new Date("2026-03-01T10:00:00.000Z"),
    id: "knowhow-decision",
    kind: "decision",
    text: "The team settled on Meilisearch for search.",
  },
  {
    createdAt: new Date("2026-03-01T11:00:00.000Z"),
    id: "knowhow-preference",
    kind: "preference",
    text: "Short answers with the code first.",
  },
  {
    aboutMemberId: BRUNO_MEMBER_ID,
    createdAt: new Date("2026-03-01T12:00:00.000Z"),
    id: "knowhow-about-member",
    kind: "knowledge",
    text: "Bruno owns the billing service.",
  },
  {
    createdAt: new Date("2026-03-01T13:00:00.000Z"),
    id: "knowhow-person-entity",
    kind: "decision",
    text: "Ana Ferreira reviews every schema change.",
    person: true,
  },
  {
    createdAt: new Date("2026-03-01T09:30:00.000Z"),
    id: "knowhow-superseded",
    kind: "knowledge",
    supersededAt: new Date("2026-03-01T10:30:00.000Z"),
    text: "The billing service deployed from main.",
  },
];

const recordKnowHowFixtures = Effect.forEach(KNOW_HOW_FIXTURES, recordMemberMemory, {
  concurrency: 1,
  discard: true,
});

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

describe("memberKnowHowFacts", () => {
  it.effect(
    "keeps impersonal member knowledge and decisions, newest first",
    () =>
      Effect.gen(function* () {
        yield* recordKnowHowFixtures;

        const facts = yield* memberKnowHowFacts({ organizationId: REINTERSECT_ORG_ID });

        expect(facts.map(({ text }) => text)).toStrictEqual([
          "The team settled on Meilisearch for search.",
          "The billing service deploys from the release branch.",
        ]);
        expect(facts[0]?.createdAt).toStrictEqual(new Date("2026-03-01T10:00:00.000Z"));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("knowHowSourcesChangedSince", () => {
  it.effect(
    "sees a know-how source recorded or superseded since the last narrative",
    () =>
      Effect.gen(function* () {
        yield* recordKnowHowFixtures;

        const changedSince = (since: Date) =>
          knowHowSourcesChangedSince({ organizationId: REINTERSECT_ORG_ID, since });

        expect(yield* changedSince(BEFORE_THE_KNOW_HOW_FACTS)).toBe(true);
        expect(yield* changedSince(BETWEEN_SOURCE_AND_SUPERSEDE)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores sources about a person that moved since the last narrative",
    () =>
      Effect.gen(function* () {
        yield* recordKnowHowFixtures;

        expect(
          yield* knowHowSourcesChangedSince({
            organizationId: REINTERSECT_ORG_ID,
            since: AFTER_THE_SHARED_SOURCES,
          }),
        ).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("putKnowHow", () => {
  it.effect(
    "writes the narrative and the run that produced it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* putKnowHow({
          generatedAt: KNOW_HOW_GENERATED_AT,
          knowHow: "The workspace runs its search on Meilisearch.",
          model: "openai/gpt-5.6-luna",
          organizationId: REINTERSECT_ORG_ID,
          version: "2026-09-18.1",
        });

        const profile = yield* db.agentMemoryScopeProfile.findUniqueOrThrow({
          where: {
            organizationId_scopeKey: {
              organizationId: REINTERSECT_ORG_ID,
              scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            },
          },
          select: {
            knowHow: true,
            knowHowGeneratedAt: true,
            knowHowModel: true,
            knowHowVersion: true,
            summary: true,
          },
        });

        expect(profile.knowHow).toBe("The workspace runs its search on Meilisearch.");
        expect(profile.knowHowGeneratedAt).toStrictEqual(KNOW_HOW_GENERATED_AT);
        expect(profile.knowHowModel).toBe("openai/gpt-5.6-luna");
        expect(profile.knowHowVersion).toBe("2026-09-18.1");
        expect(profile.summary).toContain("Reintersect builds a workspace");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "creates the workspace profile row when the workspace has none",
    () =>
      Effect.gen(function* () {
        yield* putKnowHow({
          generatedAt: KNOW_HOW_GENERATED_AT,
          knowHow: "The workspace keeps its runbooks in the handbook.",
          model: "openai/gpt-5.6-luna",
          organizationId: SANDBOX_ORG_ID,
          version: "2026-09-18.1",
        });

        expect(yield* workspaceProfile(SANDBOX_ORG_ID)).toStrictEqual({
          consolidatedAt: null,
          scopeKind: "workspace",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
