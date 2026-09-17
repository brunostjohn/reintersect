import type { MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { MemoryRepositoryAccessAllowAll, MemoryRepositoryAccessDegraded } from "./repositoryAccess";
import { allowedScopesForMember } from "./scopes";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const REPOSITORY = { repositoryId: "904812", repositoryFullName: "reintersect/reintersect" };

const seededLayer = createAllDbsLayer({ seed: true });

const allowAll = Layer.merge(seededLayer, MemoryRepositoryAccessAllowAll);

const degraded = Layer.merge(seededLayer, MemoryRepositoryAccessDegraded);

const brunoCircleIds = Effect.flatMap(PrismaService, (db) =>
  db.teamMember
    .findMany({ where: { memberId: BRUNO_MEMBER_ID, disabled: false }, select: { teamId: true } })
    .pipe(Effect.map((rows) => rows.map(({ teamId }) => teamId).sort())),
);

describe("allowedScopesForMember", () => {
  it.effect(
    "grants the member, every active circle, the workspace, and verified repositories",
    () =>
      Effect.gen(function* () {
        const scopes = yield* allowedScopesForMember({
          repositories: [REPOSITORY, REPOSITORY],
          subject: BRUNO,
        });
        const circles = yield* brunoCircleIds;

        expect(scopes[0]).toStrictEqual({
          kind: "member",
          organizationId: REINTERSECT_ORG_ID,
          memberId: BRUNO_MEMBER_ID,
        });
        expect(
          scopes
            .filter((scope) => scope.kind === "circle")
            .map((scope) => scope.teamId)
            .sort(),
        ).toStrictEqual(circles);
        expect(circles.length).toBeGreaterThan(0);
        expect(scopes).toContainEqual({ kind: "workspace", organizationId: REINTERSECT_ORG_ID });
        expect(scopes.filter((scope) => scope.kind === "repository")).toStrictEqual([
          { kind: "repository", organizationId: REINTERSECT_ORG_ID, ...REPOSITORY },
        ]);
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );

  it.effect(
    "grants no repository while the GitHub lookup is degraded",
    () =>
      Effect.gen(function* () {
        const scopes = yield* allowedScopesForMember({
          repositories: [REPOSITORY],
          subject: BRUNO,
        });
        const kinds = scopes.map((scope) => scope.kind);

        expect(kinds).not.toContain("repository");
        expect(kinds).toContain("member");
        expect(kinds).toContain("workspace");
      }).pipe(Effect.provide(degraded)),
    { timeout: 60_000 },
  );

  it.effect(
    "grants nothing to a deactivated member or a member of another workspace",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        const deactivated = yield* allowedScopesForMember({
          subject: { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: "austin" },
        });
        const foreign = yield* allowedScopesForMember({
          subject: { ...BRUNO, orgId: "someone-elses-workspace" },
        });

        expect(deactivated).toStrictEqual([]);
        expect(foreign).toStrictEqual([]);
      }).pipe(Effect.provide(allowAll)),
    { timeout: 60_000 },
  );
});
