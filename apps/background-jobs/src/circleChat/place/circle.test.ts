import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema/circleChat";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Either, Layer } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { openCircle, openCircles } from "./circle.ts";

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), PosthogTestLayer);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

interface PeerFixture {
  readonly kind: "reintersect" | "slack" | "discord";
  readonly status?: "invited" | "active" | "paused" | "disconnected";
  readonly chatChannelKind?: "text" | "forum";
  readonly organizationId?: string;
  readonly ownRole?: "host" | "peer";
}

const PLAYWRIGHT = ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]));

const CHAT_ON_METADATA = JSON.stringify({ e2eWorkerFlagsOn: [CIRCLE_CHAT_FLAG] });

const organization = Effect.fn("test.circleChat.organization")(function* (metadata: string | null) {
  const db = yield* PrismaService;

  const created = yield* db.organization.create({
    data: { id: createId(), name: "Partner", metadata },
    select: { id: true },
  });

  return created.id;
});

const circle = Effect.fn("test.circleChat.circle")(function* (kind: "chat" | "posts" = "chat") {
  const db = yield* PrismaService;

  const slug = `circle-${createId()}`;
  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: slug,
      slug,
      emoji: "💬",
      orgId: REINTERSECT_ORG_ID,
      kind,
      head: { create: { createdAt: new Date() } },
    },
    select: { id: true },
  });

  return team.id;
});

const connectedCircle = Effect.fn("test.circleChat.connectedCircle")(function* (
  other: PeerFixture,
) {
  const db = yield* PrismaService;

  const teamId = yield* circle();
  const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });

  const ownRole = other.ownRole ?? "host";

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: ownRole,
      status: "active",
      teamId,
      organizationId: REINTERSECT_ORG_ID,
      displayName: "Ours",
    },
  });
  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: other.kind,
      role: ownRole === "host" ? "peer" : "host",
      status: other.status ?? "active",
      displayName: "Theirs",
      chatChannelKind: other.chatChannelKind ?? null,
      organizationId: other.organizationId ?? null,
    },
  });

  return teamId;
});

describe("openCircle", () => {
  it.effect(
    "opens an unconnected chat circle and one mirrored to a Slack channel",
    () =>
      Effect.gen(function* () {
        const slack = yield* connectedCircle({ kind: "slack", chatChannelKind: "text" });

        expect(Either.isRight(yield* openCircle(ALL_HANDS_TEAM_ID))).toBe(true);
        expect(yield* openCircle(slack)).toEqual(
          Either.right({
            teamId: slack,
            organizationId: REINTERSECT_ORG_ID,
            kind: "chat",
            visibility: "private",
            external: false,
            connected: true,
            level: "mentions",
          }),
        );
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "carries visibility, connection and the effective agent level",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const publicCircle = yield* circle();
        const privateCircle = yield* circle();
        const tuned = yield* circle();
        const externalCircle = yield* circle();
        const slack = yield* connectedCircle({ kind: "slack", chatChannelKind: "text" });

        yield* db.team.update({ where: { id: publicCircle }, data: { visibility: "public" } });
        yield* db.team.update({ where: { id: tuned }, data: { agentLevel: "high" } });
        yield* db.team.update({
          where: { id: externalCircle },
          data: { visibility: "public", external: true, agentLevel: "high" },
        });
        yield* db.team.update({ where: { id: slack }, data: { agentLevel: "high" } });

        const scopes = yield* openCircles([
          publicCircle,
          privateCircle,
          tuned,
          externalCircle,
          slack,
        ]);

        expect(
          Array.map(scopes, ({ teamId, visibility, external, connected, level }) => ({
            teamId,
            visibility,
            external,
            connected,
            level,
          })),
        ).toEqual(
          expect.arrayContaining([
            {
              teamId: publicCircle,
              visibility: "public",
              external: false,
              connected: false,
              level: "medium",
            },
            {
              teamId: privateCircle,
              visibility: "private",
              external: false,
              connected: false,
              level: "low",
            },
            {
              teamId: tuned,
              visibility: "private",
              external: false,
              connected: false,
              level: "high",
            },
            {
              teamId: externalCircle,
              visibility: "public",
              external: true,
              connected: false,
              level: "mentions",
            },
            {
              teamId: slack,
              visibility: "private",
              external: false,
              connected: true,
              level: "mentions",
            },
          ]),
        );
        expect(scopes).toHaveLength(5);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips circles whose chat is off: a Discord forum or posts only",
    () =>
      Effect.gen(function* () {
        const forum = yield* connectedCircle({ kind: "discord", chatChannelKind: "forum" });
        const posts = yield* circle("posts");

        expect(yield* openCircle(forum)).toEqual(Either.left("connected"));
        expect(yield* openCircle(posts)).toEqual(Either.left("posts_only"));
        expect(yield* openCircle("missing-circle")).toEqual(Either.left("missing_circle"));
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "opens the host's circle shared with another workspace for every kind of work",
    () =>
      Effect.gen(function* () {
        const host = yield* connectedCircle({ kind: "reintersect" });
        const invited = yield* connectedCircle({ kind: "reintersect", status: "invited" });

        expect(Either.isRight(yield* openCircle(host))).toBe(true);
        expect(Either.isRight(yield* openCircle(invited))).toBe(true);
        expect(Either.isRight(yield* openCircle(host, { work: "local" }))).toBe(true);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a guest circle's shared structure to its host and still opens it for local work",
    () =>
      Effect.gen(function* () {
        const guest = yield* connectedCircle({ kind: "reintersect", ownRole: "peer" });
        const paused = yield* connectedCircle({
          kind: "reintersect",
          ownRole: "peer",
          status: "paused",
        });

        expect(yield* openCircle(guest)).toEqual(Either.left("follower"));
        expect(yield* openCircle(paused)).toEqual(Either.left("follower"));
        expect(yield* openCircles([guest])).toEqual([]);
        expect(Either.isRight(yield* openCircle(guest, { work: "local" }))).toBe(true);
        expect(
          Array.map(yield* openCircles([guest], { work: "local" }), ({ teamId }) => teamId),
        ).toEqual([guest]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "opens a guest circle for shared work once its host has disconnected",
    () =>
      Effect.gen(function* () {
        const ended = yield* connectedCircle({
          kind: "reintersect",
          ownRole: "peer",
          status: "disconnected",
        });

        expect(Either.isRight(yield* openCircle(ended))).toBe(true);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a shared circle off for both while the partner workspace has chat off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.organization.update({
          where: { id: REINTERSECT_ORG_ID },
          data: { metadata: CHAT_ON_METADATA },
        });

        const partnerOff = yield* organization(null);
        const partnerOn = yield* organization(CHAT_ON_METADATA);
        const off = yield* connectedCircle({ kind: "reintersect", organizationId: partnerOff });
        const on = yield* connectedCircle({ kind: "reintersect", organizationId: partnerOn });

        expect(yield* openCircle(off)).toEqual(Either.left("flag_off"));
        expect(Either.isRight(yield* openCircle(on))).toBe(true);
        expect(Array.map(yield* openCircles([off, on]), ({ teamId }) => teamId)).toEqual([on]);
      }).pipe(Effect.withConfigProvider(PLAYWRIGHT), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips every circle while the circle chat flag is off",
    () =>
      Effect.gen(function* () {
        expect(yield* openCircle(ALL_HANDS_TEAM_ID)).toEqual(Either.left("flag_off"));
        expect(yield* openCircles([ALL_HANDS_TEAM_ID])).toEqual([]);
      }).pipe(Effect.withConfigProvider(PLAYWRIGHT), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("openCircles", () => {
  it.effect(
    "keeps only the circles structuring may run in, once each",
    () =>
      Effect.gen(function* () {
        const slack = yield* connectedCircle({ kind: "slack", chatChannelKind: "text" });
        const reintersect = yield* connectedCircle({ kind: "reintersect" });
        const posts = yield* circle("posts");

        const open = yield* openCircles([
          ALL_HANDS_TEAM_ID,
          slack,
          reintersect,
          posts,
          ALL_HANDS_TEAM_ID,
          "missing-circle",
        ]);

        expect(Array.map(open, ({ teamId }) => teamId)).toHaveLength(3);
        expect(Array.map(open, ({ teamId }) => teamId)).toEqual(
          expect.arrayContaining([ALL_HANDS_TEAM_ID, slack, reintersect]),
        );
        expect(yield* openCircles([])).toEqual([]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
