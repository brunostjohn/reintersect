import type { SlackSeedConfig } from "@emulators/slack";
import type {
  SlackEmulatorApp,
  SlackEmulatorChannelName,
  SlackEmulatorChannelSeed,
  SlackEmulatorPersonName,
  SlackEmulatorPersonSeed,
} from "#testFixtures/slackEmulator/types";
import { Array, Record } from "effect";
import {
  SLACK_CONNECT_BOT_SCOPES,
  SLACK_IMPORT_BOT_SCOPES,
  SLACK_IMPORT_REQUIRED_USER_SCOPES,
} from "#services/slack/index";
import { backendUrl } from "#utils/appUrl";

export const SLACK_EMULATOR_SIGNING_SECRET = "emulated-slack-signing-secret";

export const SLACK_EMULATOR_TEAM = { id: "T000000001", name: "Acme", domain: "acme" } as const;

export const SLACK_EMULATOR_CONNECT_REDIRECT_URI = new URL(
  "/connect/slack/oauth/callback",
  backendUrl,
).toString();

export const SLACK_EMULATOR_OPENID_REDIRECT_URI = new URL(
  "/connect/view/auth/slack/callback",
  backendUrl,
).toString();

export const SLACK_EMULATOR_IMPORT_REDIRECT_URI =
  "https://app.reintersect.test/slack/import/callback";

export const SLACK_EMULATOR_CONNECT_APP = {
  name: "Reintersect Connect",
  clientId: "1111.connect",
  clientSecret: "emulated-connect-client-secret",
  appId: "A0CONNECT",
  botId: "B0CONNECT",
  botUserId: "U0CONNECTBOT",
  botName: "reintersect-connect",
} satisfies SlackEmulatorApp;

export const SLACK_EMULATOR_IMPORT_APP = {
  name: "Reintersect Import",
  clientId: "2222.import",
  clientSecret: "emulated-import-client-secret",
  appId: "A0IMPORT",
  botId: "B0IMPORT",
  botUserId: "U0IMPORTBOT",
  botName: "reintersect-import",
} satisfies SlackEmulatorApp;

export const SLACK_EMULATOR_PEOPLE: Record.ReadonlyRecord<
  SlackEmulatorPersonName,
  SlackEmulatorPersonSeed
> = {
  ada: { realName: "Ada Lovelace", email: "ada@acme.test", isAdmin: true },
  grace: { realName: "Grace Hopper", email: "grace@acme.test", isAdmin: false },
  linus: { realName: "Linus Pauling", email: "linus@acme.test", isAdmin: false },
};

export const SLACK_EMULATOR_CHANNELS: Record.ReadonlyRecord<
  SlackEmulatorChannelName,
  SlackEmulatorChannelSeed
> = {
  launch: { isPrivate: false },
  secret: { isPrivate: true },
};

export const SLACK_EMULATOR_USER_GROUPS = [
  { id: "S0ONCALL", handle: "acme-oncall", name: "Acme on-call" },
] as const;

export const slackEmulatorPersonToken = (name: SlackEmulatorPersonName) => `xoxp-emulated-${name}`;

interface OAuthAppSeedOptions {
  readonly app: SlackEmulatorApp;
  readonly redirectUris: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<string>;
  readonly userScopes: ReadonlyArray<string>;
}

const oauthAppSeed = ({ app, redirectUris, scopes, userScopes }: OAuthAppSeedOptions) => ({
  app_id: app.appId,
  client_id: app.clientId,
  client_secret: app.clientSecret,
  name: app.name,
  redirect_uris: [...redirectUris],
  scopes: [...scopes],
  user_scopes: [...userScopes],
  bot_id: app.botId,
  bot_user_id: app.botUserId,
  bot_name: app.botName,
});

export const SLACK_EMULATOR_SEED: SlackSeedConfig = {
  team: { name: SLACK_EMULATOR_TEAM.name, domain: SLACK_EMULATOR_TEAM.domain },
  users: Array.map(Record.toEntries(SLACK_EMULATOR_PEOPLE), ([name, person]) => ({
    name,
    real_name: person.realName,
    email: person.email,
    is_admin: person.isAdmin,
  })),
  channels: Array.map(Record.toEntries(SLACK_EMULATOR_CHANNELS), ([name, channel]) => ({
    name,
    is_private: channel.isPrivate,
  })),
  oauth_apps: [
    oauthAppSeed({
      app: SLACK_EMULATOR_CONNECT_APP,
      redirectUris: [SLACK_EMULATOR_CONNECT_REDIRECT_URI, SLACK_EMULATOR_OPENID_REDIRECT_URI],
      scopes: SLACK_CONNECT_BOT_SCOPES,
      userScopes: [],
    }),
    oauthAppSeed({
      app: SLACK_EMULATOR_IMPORT_APP,
      redirectUris: [SLACK_EMULATOR_IMPORT_REDIRECT_URI],
      scopes: SLACK_IMPORT_BOT_SCOPES,
      userScopes: SLACK_IMPORT_REQUIRED_USER_SCOPES,
    }),
  ],
  tokens: Array.map(Record.keys(SLACK_EMULATOR_PEOPLE), (name) => ({
    token: slackEmulatorPersonToken(name),
    type: "user" as const,
    user: name,
  })),
  signing_secret: SLACK_EMULATOR_SIGNING_SECRET,
  strict_scopes: true,
};
