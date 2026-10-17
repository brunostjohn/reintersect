import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { mrkdwnLink } from "@reintersect/tiptap/server";
import { Effect, Layer, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { readOnlyUrl } from "./link";
import { slackDate } from "./slackBlocks";
import { handleSlackCommand } from "./slackCommands";
import {
  connectSlackChannel,
  makeSlackFake,
  SLACK_GRANT,
  SlackConnectTestLayer,
  SlackVerifierTestLayer,
  seedSlackInvite,
  signedSlackForm,
} from "./slackTestFixtures";

const NOW_MS = Date.parse("2026-10-02T12:00:00.000Z");

const CIRCLE_NAME = "Launch partners";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  SlackConnectTestLayer,
  makeSlackFake().layer,
  SlackVerifierTestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

interface CommandOptions {
  readonly text: string;
  readonly channelId?: string;
  readonly secret?: string;
}

const command = ({ text, channelId = "C0GENERAL", secret }: CommandOptions) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    return yield* handleSlackCommand(
      signedSlackForm({
        path: "/connect/slack/commands",
        nowMs: NOW_MS,
        secret,
        fields: {
          team_id: SLACK_GRANT.teamId,
          api_app_id: SLACK_GRANT.appId,
          channel_id: channelId,
          user_id: "U0MEMBER",
          command: "/reintersect",
          text,
          response_url: "https://hooks.slack.com/commands/T0ACME/1/abc",
        },
      }),
    );
  });

const blockTexts = (reply: { readonly blocks: ReadonlyArray<unknown> }) =>
  JSON.stringify(reply.blocks);

const connectGeneral = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW_MS);

  const connected = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
  const organization = yield* db.organization.findUniqueOrThrow({
    where: { id: REINTERSECT_ORG_ID },
  });

  return {
    ...connected,
    names: { workspace: organization.name, circle: CIRCLE_NAME },
    link: readOnlyUrl({ id: connected.connectionId, secret: { linkNonce: connected.linkNonce } }),
  };
});

const commandsUsed = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captures = yield* posthog.getCapturedEvents;

  return captures
    .filter(({ event }) => event === "connect_chat_command_used")
    .map(({ properties }) => properties);
});

const commandList = [
  m.connect_chat_help_status(),
  m.connect_chat_help_link(),
  m.connect_chat_help_disconnect(),
  m.connect_chat_help_forget_me(),
  m.connect_chat_help_help(),
].join("\n");

describe("handleSlackCommand", () => {
  it.effect("rejects a command whose signature does not verify", () =>
    Effect.gen(function* () {
      yield* connectGeneral;

      const exit = yield* Effect.exit(command({ text: "status", secret: "someone-else" }));

      expect(exit.toString()).toContain("WebhookSignatureError");
      expect(yield* commandsUsed).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("answers help, empty and unknown input with the command list", () =>
    Effect.gen(function* () {
      const { connectionId, names } = yield* connectGeneral;

      const help = yield* command({ text: "help" });
      const empty = yield* command({ text: "  " });
      const unknown = yield* command({ text: "frobnicate now" });

      expect(help).toStrictEqual({
        response_type: "ephemeral",
        text: `${m.connect_chat_connected(names)} ${m.connect_chat_connected_explainer()}`,
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `${m.connect_chat_connected(names)} ${m.connect_chat_connected_explainer()}`,
            },
          },
          { type: "section", text: { type: "mrkdwn", text: commandList } },
        ],
      });
      expect(empty).toStrictEqual(help);
      expect(unknown).toStrictEqual(help);
      expect(yield* commandsUsed).toMatchObject([
        { target_connection_id: connectionId, provider: "slack", command: "help" },
        { target_connection_id: connectionId, provider: "slack", command: "help" },
        { target_connection_id: connectionId, provider: "slack", command: "unknown" },
      ]);

      const posthog = yield* PosthogTest;

      const [first] = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "connect_chat_command_used",
      );

      expect(first?.distinctId).toMatch(/^connect-slack:[0-9a-f]{64}$/);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("reports the host, the sharing state, other workspaces and the read-only link", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, names, link } = yield* connectGeneral;

      const alone = yield* command({ text: "status" });

      yield* db.teamConnectionPeer.create({
        data: {
          connectionId,
          kind: "reintersect",
          role: "peer",
          status: "active",
          displayName: "Partner",
        },
      });

      const shared = yield* command({ text: "STATUS" });

      expect(alone.blocks).toStrictEqual([
        { type: "section", text: { type: "mrkdwn", text: m.connect_chat_connected(names) } },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: m.connect_chat_status_active({ date: slackDate(new Date(NOW_MS)) }),
          },
        },
        { type: "section", text: { type: "mrkdwn", text: m.connect_chat_status_no_others() } },
        {
          type: "section",
          text: { type: "mrkdwn", text: mrkdwnLink(link, m.connect_chat_link_label()) },
        },
      ]);
      expect(blockTexts(shared)).toContain(m.connect_chat_status_others({ count: 1 }));
      expect(yield* commandsUsed).toMatchObject([{ command: "status" }, { command: "status" }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("explains a paused channel with its reason and deadline", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer, names } = yield* connectGeneral;
      const pausedUntil = new Date(NOW_MS + 30 * 24 * 60 * 60 * 1000);

      yield* db.teamConnectionPeer.update({
        where: { id: peer.id },
        data: { status: "paused", statusReason: "app_uninstalled", pausedUntil },
      });

      const status = yield* command({ text: "status" });

      expect(status.blocks[1]).toStrictEqual({
        type: "section",
        text: {
          type: "mrkdwn",
          text: [
            m.connect_slack_status_paused_app_removed(),
            m.connect_chat_status_paused_deadline({ date: slackDate(pausedUntil) }),
            m.connect_chat_status_paused_resume({ workspace: names.workspace }),
          ].join(" "),
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("says when a channel was disconnected and never hands out the link", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer, names, link, connectionId } = yield* connectGeneral;
      const disconnectedAt = new Date(NOW_MS - 60_000);

      yield* db.teamConnectionPeer.update({
        where: { id: peer.id },
        data: { status: "disconnected", disconnectedAt },
      });

      const status = yield* command({ text: "status" });
      const linked = yield* command({ text: "link" });
      const disconnect = yield* command({ text: "disconnect" });
      const forget = yield* command({ text: "forget-me" });

      expect(status.text).toBe(
        m.connect_slack_ended({ ...names, date: slackDate(disconnectedAt) }),
      );
      expect(linked).toStrictEqual(status);
      expect(disconnect).toStrictEqual(status);
      expect(forget).toStrictEqual(status);
      expect(blockTexts(status)).not.toContain(link);
      expect(blockTexts(status)).not.toContain(connectionId);
      expect(yield* commandsUsed).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns the read-only link the pinned notice carries", () =>
    Effect.gen(function* () {
      const { names, link } = yield* connectGeneral;

      const linked = yield* command({ text: "link" });

      expect(linked.blocks).toStrictEqual([
        { type: "section", text: { type: "mrkdwn", text: m.connect_slack_link_intro(names) } },
        {
          type: "section",
          text: { type: "mrkdwn", text: mrkdwnLink(link, m.connect_chat_link_label()) },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks to confirm a disconnect with buttons bound to this channel's peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { peer, names } = yield* connectGeneral;

      const confirm = yield* command({ text: "disconnect" });

      expect(confirm.blocks).toStrictEqual([
        {
          type: "section",
          text: { type: "mrkdwn", text: m.connect_chat_disconnect_confirm(names) },
        },
        {
          type: "section",
          text: { type: "mrkdwn", text: m.connect_slack_disconnect_effects(names) },
        },
        {
          type: "actions",
          elements: [
            {
              type: "button",
              action_id: "connect_disconnect_confirm",
              text: { type: "plain_text", text: m.common_actions_disconnect() },
              value: peer.id,
              style: "danger",
            },
            {
              type: "button",
              action_id: "connect_disconnect_cancel",
              text: { type: "plain_text", text: m.common_actions_cancel() },
              value: peer.id,
            },
          ],
        },
      ]);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "active" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks to confirm forget-me with buttons bound to this channel's peer", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const { peer, connectionId } = yield* connectGeneral;

      const confirm = yield* command({ text: "forget-me" });

      expect(confirm).toStrictEqual({
        response_type: "ephemeral",
        text: m.connect_chat_forget_confirm(),
        blocks: [
          { type: "section", text: { type: "mrkdwn", text: m.connect_chat_forget_confirm() } },
          { type: "section", text: { type: "mrkdwn", text: m.connect_chat_forget_effects() } },
          {
            type: "actions",
            elements: [
              {
                type: "button",
                action_id: "connect_forget_confirm",
                text: { type: "plain_text", text: m.connect_chat_forget_button() },
                value: peer.id,
                style: "danger",
              },
              {
                type: "button",
                action_id: "connect_forget_cancel",
                text: { type: "plain_text", text: m.common_actions_cancel() },
                value: peer.id,
              },
            ],
          },
        ],
      });
      expect(yield* commandsUsed).toMatchObject([
        { target_connection_id: connectionId, provider: "slack", command: "forget_me" },
      ]);
      expect(
        (yield* jobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "connect-chat-forget-person",
        ),
      ).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("answers a channel that is not connected without recording usage", () =>
    Effect.gen(function* () {
      yield* connectGeneral;

      const status = yield* command({ text: "status", channelId: "C0RANDOM" });
      const disconnect = yield* command({ text: "disconnect", channelId: "C0RANDOM" });

      expect(status).toStrictEqual({
        response_type: "ephemeral",
        text: m.connect_chat_not_connected(),
        blocks: [
          { type: "section", text: { type: "mrkdwn", text: m.connect_chat_not_connected() } },
          { type: "section", text: { type: "mrkdwn", text: commandList } },
        ],
      });
      expect(disconnect).toStrictEqual(status);
      expect(yield* commandsUsed).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rate limits commands per Slack team", () =>
    Effect.gen(function* () {
      yield* connectGeneral;

      const answers = yield* Effect.forEach(Array.from({ length: 31 }), () =>
        command({ text: "help", channelId: "C0RANDOM" }),
      );

      expect(
        answers.slice(0, 30).every(({ text }) => text === m.connect_chat_not_connected()),
      ).toBe(true);
      expect(answers.at(-1)).toStrictEqual({
        response_type: "ephemeral",
        text: m.connect_slack_rate_limited(),
        blocks: [
          { type: "section", text: { type: "mrkdwn", text: m.connect_slack_rate_limited() } },
        ],
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});
