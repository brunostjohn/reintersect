import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { MemberPresenceBackfill } from "./memberPresence";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const STATUS_UNTIL = new Date("2026-05-02T00:00:00.000Z");
const IN_CALL = new Date("2026-05-01T09:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

const PEOPLE = [
  { id: "ada", orgId: "acme" },
  { id: "bob", orgId: "acme" },
  { id: "cy", orgId: "acme" },
  { id: "dee", orgId: "acme" },
  { id: "eli", orgId: "acme" },
  { id: "gus", orgId: "globex" },
] as const;

const NO_PRESENCE = {
  presenceOverride: null,
  presenceOverrideUntil: null,
  customStatusEmoji: null,
  customStatusText: null,
  customStatusUntil: null,
  inCallSince: null,
};

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.user.createMany({
    data: Array.map(PEOPLE, ({ id }) => ({
      id: `user-${id}`,
      name: id,
      email: `${id}@example.test`,
      emailVerified: true,
    })),
  });
  yield* db.member.createMany({
    data: [
      {
        id: "ada",
        organizationId: "acme",
        userId: "user-ada",
        role: "member",
        createdAt: BEFORE,
        legacyCustomStatusEmoji: "🌴",
        legacyCustomStatusText: "Away",
        legacyCustomStatusUntil: STATUS_UNTIL,
      },
      { id: "bob", organizationId: "acme", userId: "user-bob", role: "member", createdAt: BEFORE },
      {
        id: "cy",
        organizationId: "acme",
        userId: "user-cy",
        role: "member",
        createdAt: AFTER,
        legacyInCallSince: IN_CALL,
      },
      {
        id: "eli",
        organizationId: "acme",
        userId: "user-eli",
        role: "member",
        createdAt: BEFORE,
        legacyInCallSince: IN_CALL,
      },
      {
        id: "gus",
        organizationId: "globex",
        userId: "user-gus",
        role: "member",
        createdAt: BEFORE,
        legacyPresenceOverride: "dnd",
        legacyPresenceOverrideUntil: STATUS_UNTIL,
      },
    ],
  });
  yield* db.member.create({
    data: {
      id: "dee",
      organizationId: "acme",
      userId: "user-dee",
      role: "member",
      createdAt: BEFORE,
      legacyCustomStatusText: "Stale legacy text",
      presence: { create: { customStatusText: "Current text" } },
    },
  });
});

const readPresence = Effect.flatMap(PrismaService, (db) =>
  db.memberPresence.findMany({
    select: {
      id: true,
      presenceOverride: true,
      presenceOverrideUntil: true,
      customStatusEmoji: true,
      customStatusText: true,
      customStatusUntil: true,
      inCallSince: true,
    },
    orderBy: { id: "asc" },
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
  MemberPresenceBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: false });

describe("MemberPresenceBackfill", () => {
  it.effect(
    "discovers workspaces with members from before the cutoff that carry a status and no presence row",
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
    "copies each status, override and call stamp into a presence row, skips members without one, once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(["acme", "globex"], (organizationId) =>
          MemberPresenceBackfill.process(processRequest(organizationId)),
        );
        const presence = yield* readPresence;

        expect(results).toEqual([
          { status: "succeeded", metrics: { created: 2 } },
          { status: "succeeded", metrics: { created: 1 } },
        ]);
        expect(presence).toEqual([
          {
            id: "ada",
            ...NO_PRESENCE,
            customStatusEmoji: "🌴",
            customStatusText: "Away",
            customStatusUntil: STATUS_UNTIL,
          },
          { id: "dee", ...NO_PRESENCE, customStatusText: "Current text" },
          { id: "eli", ...NO_PRESENCE, inCallSince: IN_CALL },
          {
            id: "gus",
            ...NO_PRESENCE,
            presenceOverride: "dnd",
            presenceOverrideUntil: STATUS_UNTIL,
          },
        ]);

        const again = yield* discover(EVERYWHERE);
        const rerun = yield* MemberPresenceBackfill.process(processRequest("acme"));

        expect(again).toEqual({ items: [], nextCursor: null });
        expect(rerun).toEqual({ status: "skipped", reason: "already_complete" });
        expect(yield* readPresence).toEqual(presence);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a workspace outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* MemberPresenceBackfill.process(
          processRequest("acme", { kind: "workspaces", workspaceIds: ["globex"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(Array.map(yield* readPresence, ({ id }) => id)).toEqual(["dee"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
