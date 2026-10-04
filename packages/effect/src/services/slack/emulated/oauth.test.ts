import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option, Redacted } from "effect";
import { SlackApiError, SlackPlatformCause, SlackTokenInvalidError } from "#errors/slack";
import {
  SLACK_CONNECT_BOT_SCOPES,
  SLACK_IMPORT_BOT_SCOPES,
  SLACK_IMPORT_REQUIRED_USER_SCOPES,
  Slack,
} from "#services/slack/index";
import {
  installSlackEmulatorBot,
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_CONNECT_REDIRECT_URI,
  SLACK_EMULATOR_IMPORT_APP,
  SLACK_EMULATOR_IMPORT_REDIRECT_URI,
  SLACK_EMULATOR_TEAM,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "#testFixtures/slackEmulator";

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

describe("Slack OAuth against the emulator", () => {
  it.live("installs the Connect app through Slack's consent page as a bot", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const authorizeUrl = yield* slack.connectAuthorizeUrl({
        state: "connect-state",
        redirectUri: SLACK_EMULATOR_CONNECT_REDIRECT_URI,
      });
      const consent = yield* emulator.authorize({ authorizeUrl, person: "ada" });
      const grant = yield* slack.connectExchangeCode({
        code: consent.code,
        redirectUri: SLACK_EMULATOR_CONNECT_REDIRECT_URI,
      });

      expect(consent).toMatchObject({
        state: "connect-state",
        redirectUri: SLACK_EMULATOR_CONNECT_REDIRECT_URI,
      });
      expect(grant).toMatchObject({
        botUserId: SLACK_EMULATOR_CONNECT_APP.botUserId,
        appId: SLACK_EMULATOR_CONNECT_APP.appId,
        teamId: SLACK_EMULATOR_TEAM.id,
        teamName: SLACK_EMULATOR_TEAM.name,
        enterpriseId: Option.none(),
        installedBySlackUserId: emulator.people.ada.id,
      });
      expect(grant.scopes).toEqual([...SLACK_CONNECT_BOT_SCOPES]);
      expect(yield* emulator.tokenActive(Redacted.value(grant.accessToken))).toBe(true);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("refuses a code that was already exchanged", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const authorizeUrl = yield* slack.connectAuthorizeUrl({
        state: "connect-state",
        redirectUri: SLACK_EMULATOR_CONNECT_REDIRECT_URI,
      });
      const { code } = yield* emulator.authorize({ authorizeUrl, person: "ada" });
      const exchange = slack.connectExchangeCode({
        code,
        redirectUri: SLACK_EMULATOR_CONNECT_REDIRECT_URI,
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

  it.live("refuses an exchange whose redirect URI differs from the consent", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const authorizeUrl = yield* slack.connectAuthorizeUrl({
        state: "connect-state",
        redirectUri: SLACK_EMULATOR_CONNECT_REDIRECT_URI,
      });
      const { code } = yield* emulator.authorize({ authorizeUrl, person: "ada" });
      const exit = yield* Effect.exit(
        slack.connectExchangeCode({ code, redirectUri: "https://evil.test/callback" }),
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

  it.live("grants the import user token with every requested user scope", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const grant = yield* importGrant;

      expect(grant).toMatchObject({
        sourceUserId: emulator.people.grace.id,
        teamId: SLACK_EMULATOR_TEAM.id,
        teamName: SLACK_EMULATOR_TEAM.name,
        isEnterpriseInstall: false,
      });
      expect(grant.scopes).toEqual([...SLACK_IMPORT_REQUIRED_USER_SCOPES]);
      expect(Redacted.value(grant.accessToken)).toMatch(/^xoxp-/);
      expect(yield* emulator.tokenActive(Redacted.value(grant.accessToken))).toBe(true);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("grants the import app's bot token with the requested bot scopes", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const grant = yield* importGrant;
      const bot = Option.getOrThrow(grant.bot);

      expect(bot.botUserId).toBe(SLACK_EMULATOR_IMPORT_APP.botUserId);
      expect(bot.scopes).toEqual([...SLACK_IMPORT_BOT_SCOPES]);
      expect(Redacted.value(bot.accessToken)).toMatch(/^xoxb-/);
      expect(yield* emulator.tokenActive(Redacted.value(bot.accessToken))).toBe(true);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("reads the workspace with both the bot and the import token", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const bot = yield* installSlackEmulatorBot("ada");
      const person = yield* importGrant;

      const expected = {
        id: SLACK_EMULATOR_TEAM.id,
        name: SLACK_EMULATOR_TEAM.name,
        domain: SLACK_EMULATOR_TEAM.domain,
        emailDomain: Option.none(),
        iconUrl: Option.none(),
      };

      expect(yield* slack.teamInfo(bot.accessToken)).toStrictEqual(expected);
      expect(yield* slack.teamInfo(person.accessToken)).toStrictEqual(expected);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("revokes a token so Slack stops accepting it", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const grant = yield* installSlackEmulatorBot("ada");

      yield* slack.revokeToken(grant.accessToken);
      yield* slack.revokeToken(grant.accessToken);

      expect(yield* emulator.tokenActive(Redacted.value(grant.accessToken))).toBe(false);
      expect(yield* Effect.exit(slack.teamInfo(grant.accessToken))).toStrictEqual(
        Exit.fail(new SlackTokenInvalidError({ operation: "teamInfo", code: "not_authed" })),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );
});
