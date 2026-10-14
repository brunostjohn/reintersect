import type { SlackBotUser } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SlackApiError, SlackPlatformCause, SlackRequestCause } from "@reintersect/effect/errors";
import { Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted, Ref, TestClock } from "effect";
import { refreshSlackActor, resolveSlackActor } from "#connect/slack/actors";
import { ConnectApplyRetryableError } from "#connect/types";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const CONNECTION_ID = "actors-connection";
const SLACK_PEER_ID = "actors-slack";
const SLACK_USER_ID = "U404";

const layerFailing = (error: SlackApiError) =>
  Layer.succeed(Slack, Slack.make(makeSlackStub({ userInfo: () => Effect.fail(error) }))).pipe(
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
  );

const slackUser = (email: Option.Option<string>): SlackBotUser => ({
  id: SLACK_USER_ID,
  teamId: "T1",
  name: "aaron",
  realName: "Aaron Boodman",
  displayName: "Aaron",
  avatarUrl: Option.none(),
  email,
  isBot: false,
  isDeleted: false,
  isStranger: false,
  isAdmin: false,
  isOwner: false,
  isPrimaryOwner: false,
});

const layerAnswering = (email: Option.Option<string>) =>
  Layer.succeed(
    Slack,
    Slack.make(makeSlackStub({ userInfo: () => Effect.succeed(slackUser(email)) })),
  ).pipe(Layer.provideMerge(createAllDbsLayer({ seed: true })));

const userNotFound = new SlackApiError({
  operation: "usersInfo",
  cause: new SlackPlatformCause({ code: "user_not_found" }),
});

const unreachable = new SlackApiError({
  operation: "usersInfo",
  cause: new SlackRequestCause({ message: "socket hang up" }),
});

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.teamConnection.create({ data: { id: CONNECTION_ID, status: "active" } });
  yield* db.teamConnectionPeer.create({
    data: {
      id: SLACK_PEER_ID,
      connectionId: CONNECTION_ID,
      kind: "slack",
      role: "peer",
      status: "active",
      chatChannelId: "C123",
      displayName: "#launch",
    },
  });
});

const AUTHOR = {
  sourcePeerId: SLACK_PEER_ID,
  slackUserId: SLACK_USER_ID,
  slack: {
    channelId: "C123",
    installation: {
      id: "actors-installation",
      botUserId: "UBOT",
      externalWorkspaceName: "Acme",
    },
    token: Redacted.make("xoxb-test"),
  },
};

const resolve = resolveSlackActor(AUTHOR);

const refresh = refreshSlackActor(AUTHOR);

const DAY_MS = 24 * 60 * 60_000;

const seedActor = (refreshedAt: Date) =>
  Effect.flatMap(PrismaService, (db) =>
    db.actor.create({
      data: {
        kind: "external",
        sourcePeerId: SLACK_PEER_ID,
        externalUserId: SLACK_USER_ID,
        displayName: "Old name",
        profileRefreshedAt: refreshedAt,
      },
    }),
  );

const countingLookups = (lookups: Ref.Ref<number>) =>
  Layer.succeed(
    Slack,
    Slack.make(
      makeSlackStub({
        userInfo: () =>
          Ref.update(lookups, (count) => count + 1).pipe(
            Effect.as(slackUser(Option.some("aaron@rocicorp.example"))),
          ),
      }),
    ),
  );

const actorRow = Effect.flatMap(PrismaService, (db) =>
  db.actor.findUniqueOrThrow({
    where: {
      sourcePeerId_externalUserId: { sourcePeerId: SLACK_PEER_ID, externalUserId: SLACK_USER_ID },
    },
    select: {
      id: true,
      kind: true,
      displayName: true,
      avatarUrl: true,
      externalWorkspaceName: true,
      private: { select: { externalEmail: true } },
      profileRefreshedAt: true,
    },
  }),
);

describe("resolveSlackActor", () => {
  it.effect("keeps the Slack person's email at home for matching them on calls", () =>
    Effect.gen(function* () {
      yield* setup;

      yield* resolve;

      expect(yield* actorRow).toMatchObject({
        displayName: "Aaron",
        private: { externalEmail: "aaron@rocicorp.example" },
      });
    }).pipe(Effect.provide(layerAnswering(Option.some("aaron@rocicorp.example")))),
  );

  it.effect("stores no email when Slack withholds it", () =>
    Effect.gen(function* () {
      yield* setup;

      yield* resolve;

      expect(yield* actorRow).toMatchObject({
        displayName: "Aaron",
        private: { externalEmail: null },
      });
    }).pipe(Effect.provide(layerAnswering(Option.none()))),
  );

  it.effect("mirrors an author Slack cannot find as a plain external actor", () =>
    Effect.gen(function* () {
      yield* setup;

      const resolved = yield* resolve;
      const actor = yield* actorRow;

      expect(resolved).toEqual({ id: actor.id });
      expect(actor).toMatchObject({
        kind: "external",
        displayName: SLACK_USER_ID,
        avatarUrl: null,
        externalWorkspaceName: "Acme",
        profileRefreshedAt: new Date(NOW),
      });
    }).pipe(Effect.provide(layerFailing(userNotFound))),
  );

  it.effect("keeps a stale profile when Slack cannot answer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      const stale = yield* db.actor.create({
        data: {
          kind: "external",
          sourcePeerId: SLACK_PEER_ID,
          externalUserId: SLACK_USER_ID,
          displayName: "Aaron",
          profileRefreshedAt: new Date(NOW - 2 * 24 * 60 * 60_000),
        },
      });
      const resolved = yield* resolve;
      const actor = yield* actorRow;

      expect(resolved).toEqual({ id: stale.id });
      expect(actor.displayName).toBe("Aaron");
    }).pipe(Effect.provide(layerFailing(userNotFound))),
  );

  it.effect("answers a known author at once, without asking Slack, however old the profile", () =>
    Effect.gen(function* () {
      const lookups = yield* Ref.make(0);

      yield* setup;

      const stale = yield* seedActor(new Date(NOW - 2 * DAY_MS));
      const resolved = yield* resolve.pipe(Effect.provide(countingLookups(lookups)));
      const actor = yield* actorRow;

      expect(resolved).toEqual({ id: stale.id });
      expect(yield* Ref.get(lookups)).toBe(0);
      expect(actor.displayName).toBe("Old name");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("retries a new author while Slack is unreachable", () =>
    Effect.gen(function* () {
      yield* setup;

      const error = yield* Effect.flip(resolve);

      expect(error).toEqual(new ConnectApplyRetryableError({ code: "request_failed" }));
    }).pipe(Effect.provide(layerFailing(unreachable))),
  );
});

describe("refreshSlackActor", () => {
  it.effect("refreshes a profile older than a day", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* seedActor(new Date(NOW - 2 * DAY_MS));
      yield* refresh;

      expect(yield* actorRow).toMatchObject({
        displayName: "Aaron",
        profileRefreshedAt: new Date(NOW),
        private: { externalEmail: "aaron@rocicorp.example" },
      });
    }).pipe(Effect.provide(layerAnswering(Option.some("aaron@rocicorp.example")))),
  );

  it.effect("leaves a profile refreshed within the day alone", () =>
    Effect.gen(function* () {
      const lookups = yield* Ref.make(0);

      yield* setup;
      yield* seedActor(new Date(NOW - DAY_MS / 2));
      yield* refresh.pipe(Effect.provide(countingLookups(lookups)));

      expect(yield* Ref.get(lookups)).toBe(0);
      expect((yield* actorRow).displayName).toBe("Old name");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("does nothing for someone who has no actor yet", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const lookups = yield* Ref.make(0);

      yield* setup;
      yield* refresh.pipe(Effect.provide(countingLookups(lookups)));

      expect(yield* Ref.get(lookups)).toBe(0);
      expect(yield* db.actor.count({ where: { sourcePeerId: SLACK_PEER_ID } })).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the stale profile when Slack cannot answer", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* seedActor(new Date(NOW - 2 * DAY_MS));
      yield* refresh;

      expect(yield* actorRow).toMatchObject({
        displayName: "Old name",
        profileRefreshedAt: new Date(NOW - 2 * DAY_MS),
      });
    }).pipe(Effect.provide(layerFailing(unreachable))),
  );
});
