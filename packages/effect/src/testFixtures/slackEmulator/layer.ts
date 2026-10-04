import { FetchHttpClient } from "@effect/platform";
import { Effect, Layer } from "effect";
import { Slack } from "#services/slack/index";
import { SlackEventVerifier } from "#services/webhooks/slack";
import { SlackEmulator } from "#testFixtures/slackEmulator/emulator";

export const SlackEmulatorTestLayer = Layer.unwrapEffect(
  Effect.map(SlackEmulator, ({ config }) =>
    Layer.mergeAll(Slack.Default, SlackEventVerifier.Default).pipe(
      Layer.provide(FetchHttpClient.layer),
      Layer.provide(Layer.setConfigProvider(config)),
    ),
  ),
).pipe(Layer.provideMerge(SlackEmulator.Default));
