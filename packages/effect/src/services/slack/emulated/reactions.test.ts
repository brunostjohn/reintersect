import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { SlackApiError, SlackPlatformCause } from "#errors/slack";
import { Slack } from "#services/slack/index";
import {
  installSlackEmulatorBot,
  SLACK_EMULATOR_CONNECT_APP,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "#testFixtures/slackEmulator";

const BOT = SLACK_EMULATOR_CONNECT_APP.botUserId;

const anchorFromAda = Effect.gen(function* () {
  const slack = yield* Slack;
  const emulator = yield* SlackEmulator;

  const { accessToken: token } = yield* installSlackEmulatorBot("ada");
  const channelId = emulator.channels.launch;

  yield* slack.joinConversation({ token, channelId });

  const ts = yield* emulator.post({ as: "ada", channel: channelId, text: "Can we ship?" });

  return { token, channelId, ts };
});

const reactionsOn = (channelId: string, ts: string) =>
  Effect.flatMap(SlackEmulator, (emulator) =>
    Effect.map(emulator.message(channelId, ts), (message) =>
      Option.match(message, { onNone: () => [], onSome: ({ reactions }) => reactions }),
    ),
  );

describe("Slack reactions against the emulator", () => {
  it.live("adds one bot reaction and settles a repeated add", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const { token, channelId, ts } = yield* anchorFromAda;
      const reaction = { token, channelId, ts, name: "eyes" };

      yield* slack.reactionsAdd(reaction);
      yield* slack.reactionsAdd(reaction);

      expect(yield* reactionsOn(channelId, ts)).toStrictEqual([{ name: "eyes", users: [BOT] }]);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("reads every reactor next to the bot", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId, ts } = yield* anchorFromAda;

      yield* emulator.react({ as: "grace", channel: channelId, ts, name: "tada" });
      yield* slack.reactionsAdd({ token, channelId, ts, name: "tada" });
      yield* emulator.react({ as: "linus", channel: channelId, ts, name: "eyes" });

      expect(yield* slack.reactionsGet({ token, channelId, ts })).toStrictEqual([
        { name: "tada", users: [emulator.people.grace.id, BOT], count: 2 },
        { name: "eyes", users: [emulator.people.linus.id], count: 1 },
      ]);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("removes only the bot's reaction and settles a repeated removal", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId, ts } = yield* anchorFromAda;
      const reaction = { token, channelId, ts, name: "white_check_mark" };

      yield* emulator.react({ as: "grace", channel: channelId, ts, name: "white_check_mark" });
      yield* slack.reactionsAdd(reaction);
      yield* slack.reactionsRemove(reaction);
      yield* slack.reactionsRemove(reaction);

      expect(yield* reactionsOn(channelId, ts)).toStrictEqual([
        { name: "white_check_mark", users: [emulator.people.grace.id] },
      ]);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("reports a reaction on a message that is gone", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { token, channelId, ts } = yield* anchorFromAda;

      yield* emulator.remove({ as: "ada", channel: channelId, ts });

      expect(
        yield* Effect.exit(slack.reactionsAdd({ token, channelId, ts, name: "eyes" })),
      ).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "reactionsAdd",
            cause: new SlackPlatformCause({ code: "message_not_found" }),
          }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );
});
