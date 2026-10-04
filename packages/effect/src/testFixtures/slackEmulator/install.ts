import type { SlackEmulatorPersonName } from "#testFixtures/slackEmulator/types";
import { Effect } from "effect";
import { Slack } from "#services/slack/index";
import { SlackEmulator } from "#testFixtures/slackEmulator/emulator";
import { SLACK_EMULATOR_CONNECT_REDIRECT_URI } from "#testFixtures/slackEmulator/seed";

export const installSlackEmulatorBot = Effect.fn("slackEmulator.installBot")(function* (
  person: SlackEmulatorPersonName,
) {
  const slack = yield* Slack;
  const emulator = yield* SlackEmulator;

  const authorizeUrl = yield* slack.connectAuthorizeUrl({
    state: "emulated-install",
    redirectUri: SLACK_EMULATOR_CONNECT_REDIRECT_URI,
  });
  const { code } = yield* emulator.authorize({ authorizeUrl, person });

  return yield* slack.connectExchangeCode({
    code,
    redirectUri: SLACK_EMULATOR_CONNECT_REDIRECT_URI,
  });
});
