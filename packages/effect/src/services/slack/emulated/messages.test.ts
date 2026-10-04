import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { SlackApiError, SlackPlatformCause } from "#errors/slack";
import { classifyDeliveryFailure, Slack } from "#services/slack/index";
import {
  installSlackEmulatorBot,
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_IMPORT_APP,
  SLACK_EMULATOR_IMPORT_REDIRECT_URI,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "#testFixtures/slackEmulator";

const ICON_URL = "https://api.reintersect.test/connect/avatar/actor-1/key";

const RICH_TEXT_BLOCKS = [
  {
    type: "rich_text",
    elements: [
      {
        type: "rich_text_section",
        elements: [
          { type: "text", text: "Launch plan", style: { bold: true } },
          { type: "text", text: "\nShipping on " },
          { type: "link", url: "https://app.reintersect.test/c/post-1", text: "Thursday" },
        ],
      },
      {
        type: "rich_text_list",
        style: "bullet",
        indent: 0,
        elements: [
          { type: "rich_text_section", elements: [{ type: "text", text: "Pricing page" }] },
        ],
      },
    ],
  },
  {
    type: "context",
    elements: [{ type: "mrkdwn", text: "<https://share.reintersect.test/c/post-1|View in full>" }],
  },
];

const CARD_BLOCKS = [
  { type: "header", text: { type: "plain_text", text: "Call" } },
  { type: "section", text: { type: "mrkdwn", text: "*Pricing sync*\nLive now" } },
];

const importGrant = Effect.gen(function* () {
  const slack = yield* Slack;
  const emulator = yield* SlackEmulator;

  const authorizeUrl = slack.authorizeUrl({
    state: "import-state",
    redirectUri: SLACK_EMULATOR_IMPORT_REDIRECT_URI,
  });
  const { code } = yield* emulator.authorize({ authorizeUrl, person: "grace" });

  return yield* slack.exchangeCode({ code, redirectUri: SLACK_EMULATOR_IMPORT_REDIRECT_URI });
});

const connectedBot = Effect.gen(function* () {
  const slack = yield* Slack;
  const emulator = yield* SlackEmulator;

  const grant = yield* installSlackEmulatorBot("ada");

  yield* slack.joinConversation({ token: grant.accessToken, channelId: emulator.channels.launch });

  return { token: grant.accessToken, channelId: emulator.channels.launch };
});

describe("Slack messages against the emulator", () => {
  it.live("posts a conversation as its author with rich text and no unfurls", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId } = yield* connectedBot;
      const posted = yield* slack.postBotMessage({
        token,
        channelId,
        text: "Launch plan",
        blocks: RICH_TEXT_BLOCKS,
        username: "Bruno St John",
        iconUrl: ICON_URL,
        unfurl: false,
      });
      const stored = Option.getOrThrow(yield* emulator.message(channelId, posted.ts));

      expect(posted.channel).toBe(channelId);
      expect(stored).toMatchObject({
        user: SLACK_EMULATOR_CONNECT_APP.botUserId,
        text: "Launch plan",
        threadTs: Option.none(),
        username: Option.some("Bruno St John"),
        iconUrl: Option.some(ICON_URL),
        unfurlLinks: Option.some(false),
        unfurlMedia: Option.some(false),
        replyBroadcast: false,
      });
      expect(stored.blocks).toStrictEqual(RICH_TEXT_BLOCKS);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("threads a broadcast reply and a card under the anchor", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId } = yield* connectedBot;
      const anchor = yield* slack.postBotMessage({ token, channelId, text: "Launch plan" });
      const reply = yield* slack.postBotMessage({
        token,
        channelId,
        text: "First reply",
        threadTs: anchor.ts,
        replyBroadcast: true,
        username: "Grace",
      });
      const card = yield* slack.postBotMessage({
        token,
        channelId,
        text: "Call: Pricing sync · Live now",
        blocks: CARD_BLOCKS,
        threadTs: anchor.ts,
        replyBroadcast: false,
      });
      const thread = yield* emulator.thread(channelId, anchor.ts);

      expect(thread.map(({ ts }) => ts)).toEqual([anchor.ts, reply.ts, card.ts]);
      expect(thread[1]).toMatchObject({
        threadTs: Option.some(anchor.ts),
        replyBroadcast: true,
        username: Option.some("Grace"),
      });
      expect(thread[2]).toMatchObject({ threadTs: Option.some(anchor.ts), replyBroadcast: false });
      expect(thread[2]?.blocks).toStrictEqual(CARD_BLOCKS);
      expect((yield* emulator.history(channelId)).map(({ ts }) => ts)).toEqual([anchor.ts]);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("leaves unset options off the message", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId } = yield* connectedBot;
      const posted = yield* slack.postBotMessage({ token, channelId, text: "Hi", unfurl: true });

      expect(Option.getOrThrow(yield* emulator.message(channelId, posted.ts))).toMatchObject({
        username: Option.none(),
        iconUrl: Option.none(),
        threadTs: Option.none(),
        unfurlLinks: Option.some(true),
        blocks: [],
      });
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("edits a message's text and blocks in place", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId } = yield* connectedBot;
      const posted = yield* slack.postBotMessage({ token, channelId, text: "Draft" });
      const updated = yield* slack.updateMessage({
        token,
        channelId,
        ts: posted.ts,
        text: "Call: Pricing sync · Ended",
        blocks: CARD_BLOCKS,
      });
      const stored = Option.getOrThrow(yield* emulator.message(channelId, posted.ts));

      expect(updated).toStrictEqual({ ts: posted.ts });
      expect(stored).toMatchObject({ text: "Call: Pricing sync · Ended", edited: true });
      expect(stored.blocks).toStrictEqual(CARD_BLOCKS);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("deletes a message and reports one that is already gone", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId } = yield* connectedBot;
      const posted = yield* slack.postBotMessage({ token, channelId, text: "Oops" });
      const remove = slack.deleteMessage({ token, channelId, ts: posted.ts });

      yield* remove;

      expect(yield* emulator.message(channelId, posted.ts)).toStrictEqual(Option.none());
      expect(yield* Effect.exit(remove)).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "chatDelete",
            cause: new SlackPlatformCause({ code: "message_not_found" }),
          }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("pauses the peer when the bot posts into a private channel it never joined", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const grant = yield* installSlackEmulatorBot("ada");
      const failure = yield* Effect.flip(
        slack.postBotMessage({
          token: grant.accessToken,
          channelId: emulator.channels.secret,
          text: "Hello",
        }),
      );

      expect(failure).toStrictEqual(
        new SlackApiError({
          operation: "chatPostMessage",
          cause: new SlackPlatformCause({ code: "not_in_channel" }),
        }),
      );
      expect(classifyDeliveryFailure(failure)).toStrictEqual({
        kind: "peerTerminal",
        code: "not_in_channel",
      });
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("posts an import message as the person without unfurls", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const grant = yield* importGrant;
      const posted = yield* slack.postMessage({
        token: grant.accessToken,
        channelId: emulator.channels.launch,
        text: "Moved to Reintersect",
      });

      expect(
        Option.getOrThrow(yield* emulator.message(emulator.channels.launch, posted.ts)),
      ).toMatchObject({
        user: emulator.people.grace.id,
        text: "Moved to Reintersect",
        unfurlLinks: Option.some(false),
        unfurlMedia: Option.some(false),
      });
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("posts the import announcement as the app in a public channel it never joined", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const grant = yield* importGrant;
      const bot = Option.getOrThrow(grant.bot);
      const channelId = emulator.channels.launch;
      const posted = yield* slack.postMessage({
        token: bot.accessToken,
        channelId,
        text: "We're moving to Reintersect",
      });

      expect(yield* emulator.members(channelId)).not.toContain(SLACK_EMULATOR_IMPORT_APP.botUserId);
      expect(Option.getOrThrow(yield* emulator.message(channelId, posted.ts))).toMatchObject({
        user: SLACK_EMULATOR_IMPORT_APP.botUserId,
        text: "We're moving to Reintersect",
        username: Option.none(),
        iconUrl: Option.none(),
      });
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("refuses the import app in a private channel it is not in", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const grant = yield* importGrant;
      const bot = Option.getOrThrow(grant.bot);
      const exit = yield* Effect.exit(
        slack.postMessage({
          token: bot.accessToken,
          channelId: emulator.channels.secret,
          text: "We're moving to Reintersect",
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "chatPostMessage",
            cause: new SlackPlatformCause({ code: "not_in_channel" }),
          }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );
});
