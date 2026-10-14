import { describe, expect, it } from "@effect/vitest";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { Slack } from "#services/slack/index";
import {
  installSlackEmulatorBot,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "#testFixtures/slackEmulator";

const MARKER = "rei_mirror_42";

const MARKED_BLOCKS = [
  { type: "section", block_id: MARKER, text: { type: "mrkdwn", text: "Shipping on Thursday" } },
  { type: "context", elements: [{ type: "mrkdwn", text: "View in full" }] },
];

const joinedBot = Effect.gen(function* () {
  const slack = yield* Slack;
  const emulator = yield* SlackEmulator;

  const { accessToken: token } = yield* installSlackEmulatorBot("ada");
  const channelId = emulator.channels.launch;
  const since = new Date((yield* Clock.currentTimeMillis) - Duration.toMillis("1 minute"));

  yield* slack.joinConversation({ token, channelId });

  return { token, channelId, since };
});

describe("Slack recent messages against the emulator", () => {
  it.live("finds a bot message in the channel by the id of its first block", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId, since } = yield* joinedBot;

      yield* emulator.post({ as: "ada", channel: channelId, text: "Can we ship?" });

      const posted = yield* slack.postBotMessage({
        token,
        channelId,
        text: "Shipping on Thursday",
        blocks: MARKED_BLOCKS,
      });
      const recent = yield* slack.recentMessages({
        token,
        channelId,
        threadTs: Option.none(),
        since,
      });
      const marked = Array.filter(recent.messages, ({ blockIds }) =>
        Array.contains(blockIds, MARKER),
      );

      expect(recent.hasMore).toBe(false);
      expect(recent.messages).toHaveLength(2);
      expect(Array.map(marked, ({ ts }) => ts)).toStrictEqual([posted.ts]);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("finds a bot reply inside its thread", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId, since } = yield* joinedBot;
      const anchor = yield* emulator.post({ as: "ada", channel: channelId, text: "Can we ship?" });
      const reply = yield* slack.postBotMessage({
        token,
        channelId,
        text: "Shipping on Thursday",
        blocks: MARKED_BLOCKS,
        threadTs: anchor,
      });
      const inChannel = yield* slack.recentMessages({
        token,
        channelId,
        threadTs: Option.none(),
        since,
      });
      const inThread = yield* slack.recentMessages({
        token,
        channelId,
        threadTs: Option.some(anchor),
        since,
      });

      const marked = Array.findFirst(inThread.messages, ({ blockIds }) =>
        Array.contains(blockIds, MARKER),
      );

      expect(Array.map(inChannel.messages, ({ ts }) => ts)).toStrictEqual([anchor]);
      expect(Option.map(marked, ({ ts, threadTs }) => ({ ts, threadTs }))).toStrictEqual(
        Option.some({ ts: reply.ts, threadTs: Option.some(anchor) }),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );
});
