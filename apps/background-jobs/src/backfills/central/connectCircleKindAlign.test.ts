import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { ConnectCircleKindAlignBackfill } from "./connectCircleKindAlign";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };

interface SeedCircle {
  readonly id: string;
  readonly orgId: string;
  readonly kind: "chat" | "posts";
  readonly createdAt?: Date;
}

const CIRCLES: ReadonlyArray<SeedCircle> = [
  { id: "forum-host", orgId: "acme", kind: "chat" },
  { id: "slack-host", orgId: "acme", kind: "posts" },
  { id: "aligned-host", orgId: "acme", kind: "chat" },
  { id: "ended-host", orgId: "acme", kind: "posts" },
  { id: "pending-host", orgId: "acme", kind: "posts" },
  { id: "unconnected", orgId: "acme", kind: "posts" },
  { id: "late-host", orgId: "acme", kind: "chat", createdAt: AFTER },
  { id: "forum-guest", orgId: "globex", kind: "chat" },
];

interface SeedPeer {
  readonly kind: "reintersect" | "slack" | "discord";
  readonly role: "host" | "peer";
  readonly status: "active" | "paused" | "revoked";
  readonly teamId?: string;
  readonly organizationId?: string;
  readonly chatChannelKind?: "text" | "forum";
}

const host = (teamId: string): SeedPeer => ({
  kind: "reintersect",
  role: "host",
  status: "active",
  teamId,
  organizationId: "acme",
});

const SLACK: SeedPeer = { kind: "slack", role: "peer", status: "active", chatChannelKind: "text" };

const FORUM: SeedPeer = {
  kind: "discord",
  role: "peer",
  status: "active",
  chatChannelKind: "forum",
};

const CONNECTIONS: ReadonlyArray<ReadonlyArray<SeedPeer>> = [
  [
    host("forum-host"),
    FORUM,
    {
      kind: "reintersect",
      role: "peer",
      status: "active",
      teamId: "forum-guest",
      organizationId: "globex",
    },
  ],
  [host("slack-host"), { ...SLACK, status: "paused" }],
  [host("aligned-host"), SLACK],
  [host("ended-host"), { ...SLACK, status: "revoked" }],
  [host("pending-host")],
  [host("late-host"), FORUM],
];

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.createMany({
    data: [
      { id: "acme", name: "Acme", createdAt: BEFORE },
      { id: "globex", name: "Globex", createdAt: BEFORE },
    ],
  });
  yield* db.team.createMany({
    data: Array.map(CIRCLES, ({ id, orgId, kind, createdAt = BEFORE }) => ({
      id,
      orgId,
      kind,
      name: id,
      slug: id,
      emoji: "🤝",
      external: true,
      createdAt,
    })),
  });
  yield* Effect.forEach(
    CONNECTIONS,
    (peers, index) =>
      Effect.gen(function* () {
        const connectionId = `connection-${index}`;

        yield* db.teamConnection.create({ data: { id: connectionId, status: "active" } });
        yield* db.teamConnectionPeer.createMany({
          data: Array.map(peers, (peer, position) => ({
            ...peer,
            id: `${connectionId}-peer-${position}`,
            connectionId,
            displayName: peer.kind,
          })),
        });
      }),
    { discard: true },
  );
});

const BY_ID = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

const readKinds = Effect.flatMap(PrismaService, (db) =>
  db.team
    .findMany({ select: { id: true, kind: true } })
    .pipe(Effect.map((rows) => Array.sort(rows, BY_ID))),
);

const processRequest = (
  teamId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "circle", id: teamId, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  ConnectCircleKindAlignBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => Layer.merge(createAllDbsLayer({ seed: false }), BackgroundJobsTestLayer);

const regateScopes = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.filterMap(jobs, (job) =>
      job.jobId === "regate-story-sources"
        ? Option.some([job.payload.organizationId, job.payload.scope] as const)
        : Option.none(),
    ),
  ),
);

describe("ConnectCircleKindAlignBackfill", () => {
  it.effect(
    "discovers circles whose own peer is live, inside the scope and before the cutoff",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = yield* discover(EVERYWHERE);
        const globex = yield* discover({ kind: "workspaces", workspaceIds: ["globex"] });

        expect(Array.map(everywhere.items, ({ id }) => id)).toEqual([
          "aligned-host",
          "ended-host",
          "forum-guest",
          "forum-host",
          "pending-host",
          "slack-host",
        ]);
        expect(everywhere.nextCursor).toBeNull();
        expect(globex.items).toEqual([
          { kind: "circle", id: "forum-guest", workspaceIds: ["globex"], attributes: {} },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "gives each live connected circle the kind its connection needs, once",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const results = yield* Effect.forEach(
          ["forum-host", "forum-guest", "slack-host", "aligned-host", "ended-host", "pending-host"],
          (teamId) => ConnectCircleKindAlignBackfill.process(processRequest(teamId)),
        );
        const kinds = yield* readKinds;
        const rerun = yield* ConnectCircleKindAlignBackfill.process(processRequest("forum-host"));

        expect(results).toEqual([
          { status: "succeeded", metrics: { toChat: 0, toPosts: 1 } },
          { status: "succeeded", metrics: { toChat: 0, toPosts: 1 } },
          { status: "succeeded", metrics: { toChat: 1, toPosts: 0 } },
          { status: "skipped", reason: "already_aligned" },
          { status: "skipped", reason: "not_connected" },
          { status: "skipped", reason: "not_connected" },
        ]);
        expect(kinds).toEqual([
          { id: "aligned-host", kind: "chat" },
          { id: "ended-host", kind: "posts" },
          { id: "forum-guest", kind: "posts" },
          { id: "forum-host", kind: "posts" },
          { id: "late-host", kind: "chat" },
          { id: "pending-host", kind: "posts" },
          { id: "slack-host", kind: "chat" },
          { id: "unconnected", kind: "posts" },
        ]);
        expect(rerun).toEqual({ status: "skipped", reason: "already_aligned" });
        expect(yield* regateScopes).toEqual([
          ["acme", { _tag: "circle", teamId: "forum-host" }],
          ["globex", { _tag: "circle", teamId: "forum-guest" }],
          ["acme", { _tag: "circle", teamId: "slack-host" }],
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a circle outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* ConnectCircleKindAlignBackfill.process(
          processRequest("forum-host", { kind: "workspaces", workspaceIds: ["globex"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(yield* readKinds).toContainEqual({ id: "forum-host", kind: "chat" });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
