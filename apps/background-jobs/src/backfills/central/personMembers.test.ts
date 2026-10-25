import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { PersonMembersBackfill } from "./personMembers";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.user.createMany({
    data: [
      { id: "user-ada", name: "  Ada Lovelace ", email: "Ada@Example.test", emailVerified: true },
      {
        id: "user-bob",
        name: "",
        firstName: "Bob",
        lastName: "Builder",
        email: "bob@example.test",
        emailVerified: true,
      },
      { id: "user-cy", name: "Cy Twombly", email: "cy@example.test", emailVerified: true },
      { id: "user-dee", name: "Dee Late", email: "dee@example.test", emailVerified: true },
      { id: "user-gus", name: "Gus Grey", email: "gus@example.test", emailVerified: true },
    ],
  });
  yield* db.member.createMany({
    data: [
      { id: "ada", organizationId: "acme", userId: "user-ada", role: "member", createdAt: BEFORE },
      { id: "bob", organizationId: "acme", userId: "user-bob", role: "member", createdAt: BEFORE },
      { id: "cy", organizationId: "acme", userId: "user-cy", role: "member", createdAt: BEFORE },
      { id: "dee", organizationId: "acme", userId: "user-dee", role: "member", createdAt: AFTER },
      {
        id: "gus",
        organizationId: "globex",
        userId: "user-gus",
        role: "member",
        createdAt: BEFORE,
      },
    ],
  });
  yield* db.person.createMany({
    data: [
      {
        id: "person-cy",
        organizationId: "acme",
        kind: "member",
        memberId: "cy",
        name: "Cy Twombly",
        normalizedName: "cy twombly",
        email: "cy@example.test",
      },
      {
        id: "person-bob-guest",
        organizationId: "acme",
        kind: "external",
        name: "Bobby",
        normalizedName: "bobby",
        email: "bob@example.test",
      },
    ],
  });
});

const readPersons = Effect.flatMap(PrismaService, (db) =>
  db.person.findMany({
    select: {
      organizationId: true,
      kind: true,
      memberId: true,
      name: true,
      normalizedName: true,
      email: true,
    },
    orderBy: [{ organizationId: "asc" }, { email: "asc" }],
  }),
);

const processRequest = (
  organizationId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "workspace", id: organizationId, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  PersonMembersBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("PersonMembersBackfill", () => {
  it.effect(
    "discovers workspaces with members from before the cutoff that have no Person",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(everywhere).toEqual({
          items: [
            { kind: "workspace", id: "acme", workspaceIds: ["acme"], attributes: { missing: 2 } },
            {
              kind: "workspace",
              id: "globex",
              workspaceIds: ["globex"],
              attributes: { missing: 1 },
            },
          ],
          nextCursor: null,
        });
        expect(globex.items).toEqual([
          { kind: "workspace", id: "globex", workspaceIds: ["globex"], attributes: { missing: 1 } },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "gives each member a Person, claims the external one with their email, and does it once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(["acme", "globex"], (organizationId) =>
          PersonMembersBackfill.process(processRequest(organizationId)),
        );
        const persons = yield* readPersons;

        expect(results).toEqual([
          { status: "succeeded", metrics: { created: 2 } },
          { status: "succeeded", metrics: { created: 1 } },
        ]);
        expect(persons).toEqual([
          {
            organizationId: "acme",
            kind: "member",
            memberId: "ada",
            name: "Ada Lovelace",
            normalizedName: "ada lovelace",
            email: "ada@example.test",
          },
          {
            organizationId: "acme",
            kind: "member",
            memberId: "bob",
            name: "Bob Builder",
            normalizedName: "bob builder",
            email: "bob@example.test",
          },
          {
            organizationId: "acme",
            kind: "member",
            memberId: "cy",
            name: "Cy Twombly",
            normalizedName: "cy twombly",
            email: "cy@example.test",
          },
          {
            organizationId: "globex",
            kind: "member",
            memberId: "gus",
            name: "Gus Grey",
            normalizedName: "gus grey",
            email: "gus@example.test",
          },
        ]);

        const claimed = yield* Effect.flatMap(PrismaService, (db) =>
          db.person.findUnique({ where: { id: "person-bob-guest" }, select: { memberId: true } }),
        );
        const again = yield* discover(EVERYWHERE);
        const rerun = yield* PersonMembersBackfill.process(processRequest("acme"));

        expect(claimed).toEqual({ memberId: "bob" });
        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readPersons).toEqual(persons);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "gives a member whose email a merged outside Person holds a Person without an email",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.organization.create({
          data: { id: "initech", name: "Initech", createdAt: BEFORE },
        });
        yield* db.user.create({
          data: {
            id: "user-eve",
            name: "Eve Moss",
            email: "eve@example.test",
            emailVerified: true,
          },
        });
        yield* db.member.create({
          data: {
            id: "eve",
            organizationId: "initech",
            userId: "user-eve",
            role: "member",
            createdAt: BEFORE,
          },
        });
        yield* db.person.createMany({
          data: [
            {
              id: "person-eve-root",
              organizationId: "initech",
              kind: "external",
              name: "Eve M.",
              normalizedName: "eve m.",
            },
            {
              id: "person-eve-merged",
              organizationId: "initech",
              kind: "external",
              name: "Eve",
              normalizedName: "eve",
              email: "eve@example.test",
              mergedIntoId: "person-eve-root",
            },
          ],
        });

        const result = yield* PersonMembersBackfill.process(processRequest("initech"));
        const person = yield* db.person.findUnique({
          where: { memberId: "eve" },
          select: { kind: true, name: true, email: true },
        });

        expect(result).toEqual({ status: "succeeded", metrics: { created: 1 } });
        expect(person).toEqual({ kind: "member", name: "Eve Moss", email: null });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* PersonMembersBackfill.process(
          processRequest("acme", { kind: "workspaces", workspaceIds: ["globex"] }),
        );
        const memberIds = (yield* readPersons).map(({ memberId }) => memberId);

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(memberIds).toEqual([null, "cy"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
