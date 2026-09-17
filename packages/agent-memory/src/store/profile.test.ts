import type { MemoryScope } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID,
  SUPERSEDED_MEMORY_ID,
  SUPERSEDING_MEMORY_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Effect } from "effect";
import { getScopeProfiles, listForSummary, putScopeProfile } from "./profile";

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const deleteSeededWorkspaceProfile = Effect.flatMap(PrismaService, (db) =>
  db.agentMemoryScopeProfile.delete({ where: { id: REINTERSECT_WORKSPACE_MEMORY_PROFILE_ID } }),
);

const put = (factsRevision: number, summary: string) =>
  putScopeProfile({
    factsRevision,
    model: "openai/gpt-5.6-luna",
    promptVersion: "2026-09-14.1",
    scope: MEMBER_SCOPE,
    summary,
    summaryKind: "model",
  });

describe("getScopeProfiles", () => {
  it.effect(
    "names the person a profile is about",
    () =>
      Effect.gen(function* () {
        const profiles = yield* getScopeProfiles({ scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE] });
        const member = profiles.find((profile) => profile.scope.kind === "member");
        const workspace = profiles.find((profile) => profile.scope.kind === "workspace");

        expect(profiles).toHaveLength(2);
        expect(member?.displayName).toBe("Bruno");
        expect(member?.scope).toStrictEqual(MEMBER_SCOPE);
        expect(member?.summary).toContain("Bruno builds Reintersect");
        expect(workspace?.displayName).toBe("Reintersect");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("putScopeProfile", () => {
  it.effect(
    "writes a fresher summary and refuses a stale one",
    () =>
      Effect.gen(function* () {
        const profiles = yield* getScopeProfiles({ scopes: [MEMBER_SCOPE] });
        const revision = profiles[0]?.factsRevision ?? 0;

        expect(yield* put(revision + 1, "Bruno leads the memory work.")).toBe(true);
        expect(yield* put(revision + 1, "A summary from an older run.")).toBe(false);

        const updated = yield* getScopeProfiles({ scopes: [MEMBER_SCOPE] });

        expect(updated[0]?.summary).toBe("Bruno leads the memory work.");
        expect(updated[0]?.summaryKind).toBe("model");
        expect(updated[0]?.summarizedRevision).toBe(revision + 1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "stamps the moment the summary was written",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const before = yield* db.agentMemoryScopeProfile.findUniqueOrThrow({
          where: {
            organizationId_scopeKey: {
              organizationId: REINTERSECT_ORG_ID,
              scopeKey: `member:${BRUNO_MEMBER_ID}`,
            },
          },
          select: { factsRevision: true, summarizedAt: true },
        });

        expect(yield* put(before.factsRevision + 1, "Bruno leads the memory work.")).toBe(true);

        const after = yield* db.agentMemoryScopeProfile.findUniqueOrThrow({
          where: {
            organizationId_scopeKey: {
              organizationId: REINTERSECT_ORG_ID,
              scopeKey: `member:${BRUNO_MEMBER_ID}`,
            },
          },
          select: { summarizedAt: true },
        });

        expect(after.summarizedAt).toStrictEqual(new Date(yield* Clock.currentTimeMillis));
        expect(after.summarizedAt).not.toStrictEqual(before.summarizedAt);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "starts a profile for a scope that has none",
    () =>
      Effect.gen(function* () {
        yield* deleteSeededWorkspaceProfile;
        yield* putScopeProfile({
          factsRevision: 1,
          model: null,
          promptVersion: "2026-09-14.1",
          scope: WORKSPACE_SCOPE,
          summary: "This workspace ships Reintersect.",
          summaryKind: "fallback",
        });

        const profiles = yield* getScopeProfiles({ scopes: [WORKSPACE_SCOPE] });

        expect(profiles).toHaveLength(1);
        expect(profiles[0]?.displayName).toBe("Reintersect");
        expect(profiles[0]?.summary).toBe("This workspace ships Reintersect.");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a model summary replace a fallback at the same revision but never the reverse",
    () =>
      Effect.gen(function* () {
        yield* deleteSeededWorkspaceProfile;
        yield* putScopeProfile({
          factsRevision: 3,
          model: null,
          promptVersion: "2026-09-14.1",
          scope: WORKSPACE_SCOPE,
          summary: "Fallback list.",
          summaryKind: "fallback",
        });

        const upgraded = yield* putScopeProfile({
          factsRevision: 3,
          model: "test-model",
          promptVersion: "2026-09-14.1",
          scope: WORKSPACE_SCOPE,
          summary: "Model prose.",
          summaryKind: "model",
        });
        const downgraded = yield* putScopeProfile({
          factsRevision: 3,
          model: null,
          promptVersion: "2026-09-14.1",
          scope: WORKSPACE_SCOPE,
          summary: "Fallback again.",
          summaryKind: "fallback",
        });

        const profiles = yield* getScopeProfiles({ scopes: [WORKSPACE_SCOPE] });

        expect(upgraded).toBe(true);
        expect(downgraded).toBe(false);
        expect(profiles[0]?.summary).toBe("Model prose.");
        expect(profiles[0]?.summaryKind).toBe("model");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("listForSummary", () => {
  it.effect(
    "lists the scope's current facts, newest first",
    () =>
      Effect.gen(function* () {
        const memories = yield* listForSummary({ limit: 10, scope: MEMBER_SCOPE });

        expect(memories).not.toHaveLength(0);
        expect(memories.map(({ id }) => id)).toContain(BRUNO_MEMORY_ID);
        expect(memories.map(({ id }) => id)).not.toContain(SUPERSEDED_MEMORY_ID);
        expect(memories.map(({ createdAt }) => createdAt.getTime())).toStrictEqual(
          [...memories].map(({ createdAt }) => createdAt.getTime()).sort((a, b) => b - a),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "puts the most salient first, then the most recently used, then the newest",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const listed = () =>
          listForSummary({ limit: 10, scope: MEMBER_SCOPE }).pipe(
            Effect.map((memories) => memories.map(({ id }) => id)),
          );

        expect(yield* listed()).toStrictEqual([BRUNO_MEMORY_ID, SUPERSEDING_MEMORY_ID]);

        yield* db.agentMemory.update({
          where: { id: SUPERSEDING_MEMORY_ID },
          data: { salience: "core" },
        });

        expect(yield* listed()).toStrictEqual([SUPERSEDING_MEMORY_ID, BRUNO_MEMORY_ID]);

        yield* db.agentMemory.update({
          where: { id: BRUNO_MEMORY_ID },
          data: { salience: "core", lastUsedAt: new Date("2026-09-15T10:00:00.000Z") },
        });

        expect(yield* listed()).toStrictEqual([BRUNO_MEMORY_ID, SUPERSEDING_MEMORY_ID]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
