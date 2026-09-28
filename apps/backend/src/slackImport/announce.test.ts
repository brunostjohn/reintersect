import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import {
  SlackApiError,
  SlackImportStateError,
  SlackPlatformCause,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Redacted } from "effect";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "#__test__/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { announceSlackImport } from "./announce";

const paid = new Paid({
  paid: true,
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  member: {
    id: AUSTIN_MEMBER_ID,
    role: "owner",
    userId: AUSTIN_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  session: { userId: AUSTIN_USER_ID, activeOrganizationId: REINTERSECT_ORG_ID },
  user: { id: AUSTIN_USER_ID, email: "austin@example.com" },
});

const platformFailure = (code: string) =>
  new SlackApiError({ operation: "chatPostMessage", cause: new SlackPlatformCause({ code }) });

const makeSlack = () => {
  const posts: { channelId: string; text: string; token: string }[] = [];

  const failures: Record<string, SlackApiError> = {
    C_OUTSIDE: platformFailure("not_in_channel"),
    C_OLD: platformFailure("is_archived"),
    C_LOCKED: platformFailure("restricted_action"),
    C_BROKEN: platformFailure("fatal_error"),
  };

  const layer = Layer.mergeAll(
    Layer.succeed(Slack, {
      postMessage: ({
        token,
        channelId,
        text,
      }: {
        token: Redacted.Redacted;
        channelId: string;
        text: string;
      }) => {
        const failure = failures[channelId];

        if (failure) return Effect.fail(failure);

        posts.push({ channelId, text, token: String(Redacted.value(token)) });

        return Effect.succeed({ ts: "1.0" });
      },
    } as unknown as Slack),
    Layer.succeed(AgentEnvironmentEncryption, {
      decryptSlackImportToken: ({ envelope }: { envelope: string }) =>
        Effect.succeed(Redacted.make(`token-for-${envelope}`)),
    } as unknown as AgentEnvironmentEncryption),
  );

  return { posts, layer };
};

const testLayer = (slack: Layer.Layer<Slack | AgentEnvironmentEncryption>) =>
  Layer.mergeAll(
    PrismaService.Default.pipe(
      Layer.provide(
        createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
      ),
    ),
    AnalyticsTestLayer,
    slack,
  );

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  const slackImport = yield* db.slackImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      source: "oauth",
      wizardStep: "announce",
      private: { create: { tokenEnvelope: "envelope" } },
    },
  });
  const channels = yield* Effect.forEach(
    ["C_GENERAL", "C_OUTSIDE", "C_OLD", "C_LOCKED", "C_BROKEN"],
    (slackChannelId) =>
      db.slackImportChannel.create({
        data: { importId: slackImport.id, slackChannelId, name: slackChannelId.toLowerCase() },
      }),
  );

  return { importId: slackImport.id, channelIds: channels.map(({ id }) => id) };
});

describe("announceSlackImport", () => {
  it.effect("skips the announcement when no channel is chosen", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId } = yield* seedImport;

      expect(yield* announceSlackImport({ importId, channelIds: [], text: "Hi" })).toStrictEqual({
        results: [],
      });

      const row = yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } });

      expect(row).toMatchObject({ wizardStep: "extras", announcedAt: null });
      expect(slack.posts).toStrictEqual([]);
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("posts sequentially and maps each Slack refusal to an outcome", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId, channelIds } = yield* seedImport;
      const [general, outside, old, locked, broken] = channelIds;

      const { results } = yield* announceSlackImport({
        importId,
        channelIds: [...channelIds, "unknown"],
        text: "We're moving to Reintersect.",
      });

      expect(results).toStrictEqual([
        { channelId: general, outcome: "posted" },
        { channelId: outside, outcome: "not_in_channel" },
        { channelId: old, outcome: "is_archived" },
        { channelId: locked, outcome: "restricted" },
        { channelId: broken, outcome: "failed" },
        { channelId: "unknown", outcome: "failed" },
      ]);
      expect(slack.posts).toHaveLength(1);
      expect(slack.posts[0]).toMatchObject({ channelId: "C_GENERAL", token: "token-for-envelope" });
      expect(slack.posts[0]?.text.startsWith("We're moving to Reintersect.\n\n")).toBe(true);

      const row = yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } });

      expect(row.wizardStep).toBe("extras");
      expect(row.announcedAt).not.toBeNull();

      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_announced",
      );

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: importId,
        channels: 1,
        failed_channels: 5,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("stays on the step when every channel refuses the post", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId, channelIds } = yield* seedImport;

      const { results } = yield* announceSlackImport({
        importId,
        channelIds: channelIds.slice(1, 2),
        text: "Hello",
      });

      expect(results).toStrictEqual([{ channelId: channelIds[1], outcome: "not_in_channel" }]);
      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "announce",
        announcedAt: null,
      });
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("posts once when the announcement is submitted twice", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId, channelIds } = yield* seedImport;
      const payload = { importId, channelIds: channelIds.slice(0, 1), text: "Hello" };

      const [first, second] = yield* Effect.all(
        [announceSlackImport(payload), announceSlackImport(payload)],
        { concurrency: 2 },
      );
      const replay = yield* announceSlackImport(payload);

      expect([first.results, second.results]).toContainEqual([
        { channelId: channelIds[0], outcome: "posted" },
      ]);
      expect([first.results, second.results]).toContainEqual([]);
      expect(replay).toStrictEqual({ results: [] });
      expect(slack.posts).toHaveLength(1);
      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "extras",
      });
      expect(
        (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "slack_import_announced",
        ),
      ).toHaveLength(1);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("never moves the wizard back to extras from a later step", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId, channelIds } = yield* seedImport;

      yield* db.slackImport.update({ where: { id: importId }, data: { wizardStep: "export" } });

      yield* announceSlackImport({ importId, channelIds: [], text: "Hi" });
      yield* announceSlackImport({ importId, channelIds: channelIds.slice(0, 1), text: "Hi" });

      expect(slack.posts).toHaveLength(1);
      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "export",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("needs a Slack connection to post", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const slackImport = yield* db.slackImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          source: "export",
          wizardStep: "announce",
        },
      });

      const exit = yield* Effect.exit(
        announceSlackImport({ importId: slackImport.id, channelIds: ["any"], text: "Hello" }),
      );

      expect(exit).toStrictEqual(Exit.fail(new SlackImportStateError({ expected: "connected" })));
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });
});
