import type { SlackBotUser } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { describe, expect, it, vi } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { m } from "@reintersect/copy/messages";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Layer, Option, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { slackDisconnectedNotice } from "./slackCopy";
import {
  acceptSlackInteraction,
  answerSlackInteraction,
  type SlackBlockActions,
} from "./slackInteractions";
import {
  connectSlackChannel,
  makeSlackFake,
  SLACK_GRANT,
  SLACK_NOTICE_TS,
  SlackConnectTestLayer,
  SlackVerifierTestLayer,
  seedSlackInvite,
  signedSlackForm,
  slackPostTs,
} from "./slackTestFixtures";

const NOW_MS = Date.parse("2026-10-02T12:00:00.000Z");

const RESPONSE_URL = "https://hooks.slack.com/actions/T0ACME/1/abc";

const CIRCLE_NAME = "Launch partners";

const slackUser = (id: string, roles: Partial<SlackBotUser> = {}) =>
  ({
    id,
    teamId: SLACK_GRANT.teamId,
    name: id.toLowerCase(),
    realName: id,
    displayName: id,
    avatarUrl: Option.none(),
    email: Option.none(),
    isBot: false,
    isDeleted: false,
    isStranger: false,
    isAdmin: false,
    isOwner: false,
    isPrimaryOwner: false,
    ...roles,
  }) satisfies SlackBotUser;

const withSlack = (slack: ReturnType<typeof makeSlackFake>) =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    SlackConnectTestLayer,
    slack.layer,
    SlackVerifierTestLayer,
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

interface InteractionOptions {
  readonly actionId: string;
  readonly peerId: string;
  readonly userId?: string;
  readonly channelId?: string;
}

const interaction = ({
  actionId,
  peerId,
  userId = SLACK_GRANT.installedBySlackUserId,
  channelId = "C0GENERAL",
}: InteractionOptions) =>
  ({
    type: "block_actions",
    api_app_id: SLACK_GRANT.appId,
    team: { id: SLACK_GRANT.teamId },
    user: { id: userId },
    channel: { id: channelId },
    response_url: RESPONSE_URL,
    actions: [{ action_id: actionId, value: peerId }],
  }) satisfies SlackBlockActions;

const connectGeneral = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW_MS);

  const connected = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
  const organization = yield* db.organization.findUniqueOrThrow({
    where: { id: REINTERSECT_ORG_ID },
  });

  return { ...connected, names: { workspace: organization.name, circle: CIRCLE_NAME } };
});

const responses = (slack: ReturnType<typeof makeSlackFake>) =>
  slack.calls
    .filter(({ method }) => method === "respond")
    .map(({ responseUrl, message }) => ({ responseUrl, message }));

const replaced = (text: string) => ({
  responseUrl: RESPONSE_URL,
  message: {
    text,
    blocks: [{ type: "section", text: { type: "mrkdwn", text } }],
    replaceOriginal: true,
  },
});

const peerDisconnects = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captures = yield* posthog.getCapturedEvents;

  return captures.filter(({ event }) => event === "circle_connection_disconnected");
});

const forgetJobs = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return (yield* jobs.getScheduledJobs).filter(
    ({ jobId }) => jobId === "connect-chat-forget-person",
  );
});

const forgetMeUses = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captures = yield* posthog.getCapturedEvents;

  return captures.filter(({ event }) => event === "connect_chat_forget_me_used");
});

describe("acceptSlackInteraction", () => {
  const accept = (fields: Readonly<Record<string, string>>, secret?: string) =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      return yield* acceptSlackInteraction(
        signedSlackForm({ path: "/connect/slack/interactions", nowMs: NOW_MS, fields, secret }),
      );
    });

  const clicked = JSON.stringify(
    interaction({ actionId: "connect_disconnect_cancel", peerId: "peer-1" }),
  );

  it.effect("rejects a payload whose signature does not verify", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(accept({ payload: clicked }, "someone-else"));

      expect(exit.toString()).toContain("WebhookSignatureError");
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("accepts a signed button click and ignores other interactions", () =>
    Effect.gen(function* () {
      const accepted = yield* accept({ payload: clicked });
      const shortcut = yield* accept({ payload: JSON.stringify({ type: "shortcut" }) });
      const broken = yield* Effect.exit(accept({ payload: "{not json" }));

      expect(Option.map(accepted, ({ actions }) => actions[0].action_id)).toStrictEqual(
        Option.some("connect_disconnect_cancel"),
      );
      expect(shortcut).toStrictEqual(Option.none());
      expect(broken.toString()).toContain("WebhookPayloadError");
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("drops clicks once the Slack team is over its budget", () =>
    Effect.gen(function* () {
      const accepted = yield* Effect.forEach(Array.from({ length: 31 }), () =>
        accept({ payload: clicked }),
      );

      expect(accepted.slice(0, 30).every(Option.isSome)).toBe(true);
      expect(accepted.at(-1)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );
});

describe("answerSlackInteraction", () => {
  it.effect("disconnects the channel for the installer, as the peer, exactly once", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer, connectionId, installationId, names } = yield* connectGeneral;
      const confirm = interaction({ actionId: "connect_disconnect_confirm", peerId: peer.id });

      yield* answerSlackInteraction(confirm);
      yield* answerSlackInteraction(confirm);

      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "disconnected", statusReason: "disconnected_by_peer" });
      expect(
        yield* db.connectChatInstallation.findUniqueOrThrow({ where: { id: installationId } }),
      ).toMatchObject({ status: "revoked" });
      expect(responses(slack)).toStrictEqual([
        replaced(m.connect_slack_disconnect_done(names)),
        replaced(m.connect_slack_disconnect_done(names)),
      ]);
      expect(
        slack.calls.filter(({ method }) =>
          ["postBotMessage", "pinMessage", "unpinMessage"].includes(method),
        ),
      ).toMatchObject([
        { method: "postBotMessage" },
        { method: "pinMessage", ts: SLACK_NOTICE_TS },
        {
          method: "postBotMessage",
          text: slackDisconnectedNotice({
            circleName: CIRCLE_NAME,
            workspaceName: names.workspace,
          }),
        },
        { method: "pinMessage", ts: slackPostTs(1) },
        { method: "unpinMessage", ts: SLACK_NOTICE_TS },
      ]);
      expect(yield* peerDisconnects).toMatchObject([
        {
          properties: {
            target_connection_id: connectionId,
            by: "peer",
            peer_kind: "slack",
            reason: "manual",
          },
        },
      ]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("lets a Slack workspace admin disconnect the channel", () => {
    const slack = makeSlackFake({
      userInfo: ({ userId }) => Effect.succeed(slackUser(userId, { isAdmin: true })),
    });

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer } = yield* connectGeneral;

      yield* answerSlackInteraction(
        interaction({ actionId: "connect_disconnect_confirm", peerId: peer.id, userId: "U0ADMIN" }),
      );

      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "disconnected" });
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("refuses anyone else and names who can disconnect", () => {
    const slack = makeSlackFake({
      userInfo: ({ userId }) =>
        Effect.succeed(
          userId === "U0OUTSIDER"
            ? slackUser(userId, { isAdmin: true, teamId: "T0ELSEWHERE" })
            : slackUser(userId),
        ),
    });

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer } = yield* connectGeneral;

      yield* answerSlackInteraction(
        interaction({
          actionId: "connect_disconnect_confirm",
          peerId: peer.id,
          userId: "U0MEMBER",
        }),
      );
      yield* answerSlackInteraction(
        interaction({
          actionId: "connect_disconnect_confirm",
          peerId: peer.id,
          userId: "U0OUTSIDER",
        }),
      );

      const refusal = m.connect_slack_disconnect_refused({
        installer: `<@${SLACK_GRANT.installedBySlackUserId}>`,
      });

      expect(responses(slack)).toStrictEqual([replaced(refusal), replaced(refusal)]);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "active" });
      expect(yield* peerDisconnects).toStrictEqual([]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect(
    "answers that the disconnect failed and keeps the channel live on a database failure",
    () => {
      const slack = makeSlackFake();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const { peer } = yield* connectGeneral;
        const transaction = vi.spyOn(db, "$transaction").mockReturnValueOnce(
          Effect.fail(
            new PrismaConnectionError({
              cause: {} as never,
              operation: "$transaction",
              model: "TeamConnectionPeer",
            }),
          ),
        );

        yield* answerSlackInteraction(
          interaction({ actionId: "connect_disconnect_confirm", peerId: peer.id }),
        );

        transaction.mockRestore();

        expect(responses(slack)).toStrictEqual([replaced(m.connect_chat_disconnect_failed())]);
        expect(
          yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
        ).toMatchObject({ status: "active" });
        expect(yield* peerDisconnects).toStrictEqual([]);
      }).pipe(Effect.provide(withSlack(slack)));
    },
  );

  it.effect("cancels without changing anything", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer } = yield* connectGeneral;

      yield* answerSlackInteraction(
        interaction({ actionId: "connect_disconnect_cancel", peerId: peer.id }),
      );

      expect(responses(slack)).toStrictEqual([replaced(m.connect_chat_disconnect_cancelled())]);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "active" });
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("queues forgetting the person who confirmed forget-me and records it once", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const { peer, connectionId } = yield* connectGeneral;

      yield* answerSlackInteraction(
        interaction({ actionId: "connect_forget_confirm", peerId: peer.id, userId: "U0MEMBER" }),
      );

      expect(responses(slack)).toStrictEqual([replaced(m.connect_chat_forget_queued())]);
      expect(yield* forgetJobs).toMatchObject([
        {
          jobId: "connect-chat-forget-person",
          payload: { peerId: peer.id, externalUserId: "U0MEMBER" },
          options: { attempts: 4 },
        },
      ]);

      const [used, ...rest] = yield* forgetMeUses;

      expect(rest).toStrictEqual([]);
      expect(used?.properties).toMatchObject({
        target_connection_id: connectionId,
        provider: "slack",
      });
      expect(used?.distinctId).toMatch(/^connect-slack:[0-9a-f]{64}$/);
      expect(JSON.stringify(used)).not.toContain("U0MEMBER");
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("cancels forget-me without queueing anything", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const { peer } = yield* connectGeneral;

      yield* answerSlackInteraction(
        interaction({ actionId: "connect_forget_cancel", peerId: peer.id, userId: "U0MEMBER" }),
      );

      expect(responses(slack)).toStrictEqual([replaced(m.connect_chat_forget_cancelled())]);
      expect(yield* forgetJobs).toStrictEqual([]);
      expect(yield* forgetMeUses).toStrictEqual([]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("never queues forget-me for a disconnected channel", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer } = yield* connectGeneral;

      yield* db.teamConnectionPeer.update({
        where: { id: peer.id },
        data: { status: "disconnected", disconnectedAt: new Date(NOW_MS - 60_000) },
      });
      yield* answerSlackInteraction(
        interaction({ actionId: "connect_forget_confirm", peerId: peer.id, userId: "U0MEMBER" }),
      );

      expect(responses(slack)).toMatchObject([{ message: { replaceOriginal: true } }]);
      expect(JSON.stringify(responses(slack))).not.toContain(m.connect_chat_forget_queued());
      expect(yield* forgetJobs).toStrictEqual([]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("never disconnects a peer from a click in another channel", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer } = yield* connectGeneral;

      yield* answerSlackInteraction(
        interaction({
          actionId: "connect_disconnect_confirm",
          peerId: peer.id,
          channelId: "C0RANDOM",
        }),
      );

      expect(responses(slack)).toMatchObject([
        { message: { text: m.connect_chat_not_connected(), replaceOriginal: true } },
      ]);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "active" });
    }).pipe(Effect.provide(withSlack(slack)));
  });
});
