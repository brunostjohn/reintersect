import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { SlackApiError, SlackPlatformCause } from "#errors/slack";
import { Slack } from "#services/slack/index";
import {
  SLACK_EMULATOR_OPENID_REDIRECT_URI,
  SLACK_EMULATOR_TEAM,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "#testFixtures/slackEmulator";

const signInUrl = Effect.flatMap(Slack, (slack) =>
  slack.connectOpenIdAuthorizeUrl({
    state: "view-state",
    nonce: "view-nonce",
    redirectUri: SLACK_EMULATOR_OPENID_REDIRECT_URI,
  }),
);

describe("Sign in with Slack against the emulator", () => {
  it.live("identifies the person who signed in and carries the nonce back", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const consent = yield* emulator.signIn({ authorizeUrl: yield* signInUrl, person: "grace" });
      const identity = yield* slack.connectOpenIdExchange({
        code: consent.code,
        redirectUri: SLACK_EMULATOR_OPENID_REDIRECT_URI,
      });

      expect(consent).toMatchObject({
        state: "view-state",
        redirectUri: SLACK_EMULATOR_OPENID_REDIRECT_URI,
      });
      expect(identity).toMatchObject({
        userId: emulator.people.grace.id,
        teamId: SLACK_EMULATOR_TEAM.id,
        name: Option.some("Grace Hopper"),
        nonce: Option.some("view-nonce"),
      });
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("refuses a sign-in code that was already exchanged", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { code } = yield* emulator.signIn({ authorizeUrl: yield* signInUrl, person: "ada" });
      const exchange = slack.connectOpenIdExchange({
        code,
        redirectUri: SLACK_EMULATOR_OPENID_REDIRECT_URI,
      });

      yield* exchange;

      expect(yield* Effect.exit(exchange)).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "connectOauthAccess",
            cause: new SlackPlatformCause({ code: "invalid_code" }),
          }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("refuses an exchange whose redirect URI differs from the sign-in", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { code } = yield* emulator.signIn({ authorizeUrl: yield* signInUrl, person: "ada" });
      const exit = yield* Effect.exit(
        slack.connectOpenIdExchange({ code, redirectUri: "https://evil.test/callback" }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "connectOauthAccess",
            cause: new SlackPlatformCause({ code: "bad_redirect_uri" }),
          }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );
});
