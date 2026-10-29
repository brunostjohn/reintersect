import type { MemoryScopeCircle } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import {
  PUBLIC_CIRCLE_MEMORY_SCOPES_MAX,
  publicCircleMemoryScopes,
  publicCirclesWithMemory,
} from "./publicCircleScopes";

const TEST_TIMEOUT = { timeout: 60_000 };

const REMEMBERED_AT = new Date("2030-01-01T00:00:00.000Z");

const MINUTE_MS = 60_000;

interface CircleOptions {
  readonly orgId: string;
  readonly visibility: "public" | "private";
  readonly external?: boolean;
}

const circle = Effect.fn("test.publicCircleScopes.circle")(function* ({
  orgId,
  visibility,
  external = false,
}: CircleOptions) {
  const db = yield* PrismaService;

  const slug = `circle-${createId()}`;
  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: slug,
      slug,
      emoji: "💬",
      orgId,
      visibility,
      external,
      head: { create: { createdAt: new Date() } },
    },
    select: { id: true },
  });

  return team.id;
});

interface RememberOptions {
  readonly orgId: string;
  readonly teamId: string;
  readonly createdAt?: Date;
  readonly forgotten?: boolean;
}

const remember = Effect.fn("test.publicCircleScopes.remember")(function* ({
  orgId,
  teamId,
  createdAt = REMEMBERED_AT,
  forgotten = false,
}: RememberOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: orgId,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      kind: "knowledge",
      text: `Circle ${teamId} remembers something.`,
      contentHash: id,
      createdAt,
      updatedAt: createdAt,
      forgottenAt: forgotten ? createdAt : null,
    },
  });
});

const rememberingCircle = Effect.fn("test.publicCircleScopes.rememberingCircle")(function* (
  options: CircleOptions,
) {
  const teamId = yield* circle(options);

  yield* remember({ orgId: options.orgId, teamId });

  return teamId;
});

const connect = Effect.fn("test.publicCircleScopes.connect")(function* (teamId: string) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          { kind: "slack", role: "peer", status: "active", displayName: "Rocicorp" },
        ],
      },
    },
  });
});

const teamIdsOf = (scopes: ReadonlyArray<MemoryScopeCircle>) =>
  Array.map(scopes, ({ teamId }) => teamId);

describe("publicCircleMemoryScopes", () => {
  it.effect(
    "hands an unconnected circle every other public circle that remembers something, connected ones included",
    () =>
      Effect.gen(function* () {
        const design = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
        });
        const shared = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
          external: true,
        });
        const hidden = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "private",
        });
        const elsewhere = yield* rememberingCircle({ orgId: SANDBOX_ORG_ID, visibility: "public" });

        yield* connect(shared);

        const scopes = yield* publicCircleMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          circleId: ALL_HANDS_TEAM_ID,
          connected: false,
        });
        const teamIds = teamIdsOf(scopes);

        expect(teamIds).toEqual(expect.arrayContaining([design, shared]));
        expect(Array.intersection(teamIds, [hidden, elsewhere, ALL_HANDS_TEAM_ID])).toEqual([]);
        expect(
          Array.every(scopes, ({ organizationId }) => organizationId === REINTERSECT_ORG_ID),
        ).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves out a public circle with no current memory",
    () =>
      Effect.gen(function* () {
        const quiet = yield* circle({ orgId: REINTERSECT_ORG_ID, visibility: "public" });
        const forgotten = yield* circle({ orgId: REINTERSECT_ORG_ID, visibility: "public" });
        const design = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
        });

        yield* remember({ orgId: REINTERSECT_ORG_ID, teamId: forgotten, forgotten: true });

        const teamIds = teamIdsOf(
          yield* publicCircleMemoryScopes({
            organizationId: REINTERSECT_ORG_ID,
            circleId: ALL_HANDS_TEAM_ID,
            connected: false,
          }),
        );

        expect(teamIds).toContain(design);
        expect(Array.intersection(teamIds, [quiet, forgotten])).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves out the public circle Reintersect is speaking in",
    () =>
      Effect.gen(function* () {
        const speaking = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
        });
        const design = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
        });

        const teamIds = teamIdsOf(
          yield* publicCircleMemoryScopes({
            organizationId: REINTERSECT_ORG_ID,
            circleId: speaking,
            connected: false,
          }),
        );

        expect(teamIds).toContain(design);
        expect(teamIds).not.toContain(speaking);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "hands a connected circle nothing",
    () =>
      Effect.gen(function* () {
        yield* rememberingCircle({ orgId: REINTERSECT_ORG_ID, visibility: "public" });

        const scopes = yield* publicCircleMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          circleId: ALL_HANDS_TEAM_ID,
          connected: true,
        });

        expect(scopes).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "hands an external circle nothing even once its connection has ended",
    () =>
      Effect.gen(function* () {
        const external = yield* circle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "private",
          external: true,
        });

        yield* rememberingCircle({ orgId: REINTERSECT_ORG_ID, visibility: "public" });

        const scopes = yield* publicCircleMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          circleId: external,
          connected: false,
        });

        expect(scopes).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "hands a circle from another workspace nothing",
    () =>
      Effect.gen(function* () {
        yield* rememberingCircle({ orgId: REINTERSECT_ORG_ID, visibility: "public" });

        const scopes = yield* publicCircleMemoryScopes({
          organizationId: SANDBOX_ORG_ID,
          circleId: ALL_HANDS_TEAM_ID,
          connected: false,
        });

        expect(scopes).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});

describe("publicCirclesWithMemory", () => {
  it.effect(
    "keeps the public circles with the newest memory, up to the cap",
    () =>
      Effect.gen(function* () {
        const circles = yield* Effect.forEach(
          Array.range(0, PUBLIC_CIRCLE_MEMORY_SCOPES_MAX),
          (index) =>
            Effect.gen(function* () {
              const teamId = yield* circle({ orgId: REINTERSECT_ORG_ID, visibility: "public" });

              yield* remember({
                orgId: REINTERSECT_ORG_ID,
                teamId,
                createdAt: new Date(REMEMBERED_AT.getTime() + index * MINUTE_MS),
              });

              return teamId;
            }),
        );

        const teamIds = teamIdsOf(
          yield* publicCirclesWithMemory({
            organizationId: REINTERSECT_ORG_ID,
            exceptCircleId: ALL_HANDS_TEAM_ID,
          }),
        );

        expect(teamIds).toHaveLength(PUBLIC_CIRCLE_MEMORY_SCOPES_MAX);
        expect(teamIds[0]).toBe(circles[PUBLIC_CIRCLE_MEMORY_SCOPES_MAX]);
        expect(teamIds).not.toContain(circles[0]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "lists every public circle that remembers something when no circle is left out",
    () =>
      Effect.gen(function* () {
        const design = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
        });
        const hidden = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "private",
        });
        const elsewhere = yield* rememberingCircle({ orgId: SANDBOX_ORG_ID, visibility: "public" });

        const teamIds = teamIdsOf(
          yield* publicCirclesWithMemory({ organizationId: REINTERSECT_ORG_ID }),
        );
        const withoutDesign = teamIdsOf(
          yield* publicCirclesWithMemory({
            organizationId: REINTERSECT_ORG_ID,
            exceptCircleId: design,
          }),
        );

        expect(teamIds).toContain(design);
        expect(Array.intersection(teamIds, [hidden, elsewhere])).toEqual([]);
        expect(withoutDesign).not.toContain(design);
        expect(Array.difference(teamIds, withoutDesign)).toEqual([design]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "lists public circles beside an external one, for reads no connected group sees",
    () =>
      Effect.gen(function* () {
        const external = yield* circle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "private",
          external: true,
        });
        const design = yield* rememberingCircle({
          orgId: REINTERSECT_ORG_ID,
          visibility: "public",
        });

        yield* connect(external);

        const teamIds = teamIdsOf(
          yield* publicCirclesWithMemory({
            organizationId: REINTERSECT_ORG_ID,
            exceptCircleId: external,
          }),
        );

        expect(teamIds).toContain(design);
        expect(teamIds).not.toContain(external);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
