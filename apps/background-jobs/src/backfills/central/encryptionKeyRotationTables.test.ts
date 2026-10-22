import type { FakeSealedPrismaOptions } from "./encryptionKeyRotationTestFixtures";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import {
  AgentEnvironmentEncryption,
  AppSecretsEncryption,
  openAppEnvVar,
  openAppSigningSecrets,
  openDeliveryDataSecrets,
  openInstallConfigSecrets,
  openIntegrationSecrets,
  sealAppEnvVar,
  sealAppSigningKey,
  sealInstallConfigSecrets,
  sealIntegrationSecrets,
} from "@reintersect/effect/services";
import { Effect, Redacted, Schema, TestClock } from "effect";
import {
  AgentEnvironmentVariableSecrets,
  ChatImportTokens,
  CodingCommandEnvironments,
  DiscordConnectWebhookTokens,
  SlackConnectBotTokens,
} from "./encryptionKeyRotationAgentTables";
import {
  AppEnvVars,
  AppInstallConfigs,
  AppLifecycleDeliveries,
  AppSigningKeys,
} from "./encryptionKeyRotationAppTables";
import {
  MemberGithubTokens,
  MemberLinearTokens,
  WorkspaceGithubTokens,
  WorkspaceGranolaTokens,
  WorkspaceLinearTokens,
} from "./encryptionKeyRotationIntegrationTables";
import {
  McpClientRegistrations,
  McpConnectionCredentials,
  McpConnectorClientSecrets,
} from "./encryptionKeyRotationMcpTables";
import { SEALED_TABLES } from "./encryptionKeyRotationTables";
import {
  fakeSealedPrisma,
  ONLY_NEW,
  ONLY_OLD,
  ONLY_STRAY,
  ROTATED,
  withKeys,
  writtenString,
} from "./encryptionKeyRotationTestFixtures";

type RotationTable = (typeof SEALED_TABLES)[number];

const sealOld = withKeys(ONLY_OLD);

const openNew = withKeys(ONLY_NEW);

const rotateTable = (table: RotationTable, rows: FakeSealedPrismaOptions["rows"]) => {
  const prisma = fakeSealedPrisma({ rows });

  return Effect.gen(function* () {
    const step = yield* table.step({ workspaces: undefined, after: null });

    return { step, writes: prisma.writes };
  }).pipe(Effect.provide(prisma.layer), withKeys(ROTATED));
};

const ONE_RESEALED = { resealed: 1, raced: 0, current: 0, unreadable: 0 };

const INSTALL_CONFIG = { apiKey: "install-secret", region: "eu" };

describe("encryption key rotation tables", () => {
  it.effect("reseals an agent environment variable under its variable, scope and key", () =>
    Effect.gen(function* () {
      const binding = {
        variableId: "variable-1",
        scope: { type: "member" as const, id: "member-1" },
        key: "API_TOKEN",
      };
      const encryptedValue = yield* sealOld(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encrypt({ ...binding, value: "env-secret" }),
        ),
      );

      const { step, writes } = yield* rotateTable(AgentEnvironmentVariableSecrets, {
        agentEnvironmentVariableSecret: [
          {
            variableId: "variable-1",
            encryptedValue,
            variable: { key: "API_TOKEN", memberId: "member-1", organizationId: null },
          },
        ],
      });
      const opened = yield* openNew(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.decrypt({ ...binding, envelope: writtenString(writes[0], "encryptedValue") }),
        ),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]).toMatchObject({
        model: "agentEnvironmentVariableSecret",
        where: { variableId: "variable-1", encryptedValue },
      });
      expect(Redacted.value(opened)).toBe("env-secret");
    }),
  );

  it.effect("reseals a workspace variable under its organization scope", () =>
    Effect.gen(function* () {
      const binding = {
        variableId: "variable-2",
        scope: { type: "organization" as const, id: "org-1" },
        key: "SHARED_TOKEN",
      };
      const encryptedValue = yield* sealOld(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encrypt({ ...binding, value: "shared-secret" }),
        ),
      );

      const { writes } = yield* rotateTable(AgentEnvironmentVariableSecrets, {
        agentEnvironmentVariableSecret: [
          {
            variableId: "variable-2",
            encryptedValue,
            variable: { key: "SHARED_TOKEN", memberId: null, organizationId: "org-1" },
          },
        ],
      });
      const opened = yield* openNew(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.decrypt({ ...binding, envelope: writtenString(writes[0], "encryptedValue") }),
        ),
      );

      expect(Redacted.value(opened)).toBe("shared-secret");
    }),
  );

  it.effect("counts a variable with no owner scope as unreadable without writing", () =>
    Effect.gen(function* () {
      const encryptedValue = yield* sealOld(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encrypt({
            variableId: "variable-3",
            scope: { type: "organization", id: "org-1" },
            key: "ORPHAN_TOKEN",
            value: "orphan-secret",
          }),
        ),
      );

      const { step, writes } = yield* rotateTable(AgentEnvironmentVariableSecrets, {
        agentEnvironmentVariableSecret: [
          {
            variableId: "variable-3",
            encryptedValue,
            variable: { key: "ORPHAN_TOKEN", memberId: null, organizationId: null },
          },
        ],
      });

      expect(step.tally).toEqual({ resealed: 0, raced: 0, current: 0, unreadable: 1 });
      expect(writes).toEqual([]);
    }),
  );

  it.effect("reseals a coding command environment under its command id", () =>
    Effect.gen(function* () {
      const encryptedEnvironment = yield* sealOld(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encryptCommandEnvironment({
            commandId: "command-1",
            values: { API_TOKEN: "command-secret" },
          }),
        ),
      );

      const { step, writes } = yield* rotateTable(CodingCommandEnvironments, {
        memberAgentConversationCodingCommandEnvironment: [
          { id: "environment-1", commandId: "command-1", encryptedEnvironment },
        ],
      });
      const opened = yield* openNew(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.decryptCommandEnvironment({
            commandId: "command-1",
            envelope: writtenString(writes[0], "encryptedEnvironment"),
          }),
        ),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ id: "environment-1", encryptedEnvironment });
      expect(Redacted.value(opened)).toEqual({ API_TOKEN: "command-secret" });
    }),
  );

  it.effect("reseals only the chat import token that still needs the previous key", () =>
    Effect.gen(function* () {
      const tokenEnvelope = yield* sealOld(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encryptChatImportToken({
            importId: "import-1",
            token: Redacted.make("xoxp-secret"),
          }),
        ),
      );
      const botTokenEnvelope = yield* openNew(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encryptChatImportBotToken({
            importId: "import-1",
            token: Redacted.make("xoxb-secret"),
          }),
        ),
      );

      const { step, writes } = yield* rotateTable(ChatImportTokens, {
        chatImportPrivate: [{ importId: "import-1", tokenEnvelope, botTokenEnvelope }],
      });
      const opened = yield* openNew(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          Effect.all({
            token: encryption.decryptChatImportToken({
              importId: "import-1",
              envelope: writtenString(writes[0], "tokenEnvelope"),
            }),
            bot: encryption.decryptChatImportBotToken({
              importId: "import-1",
              envelope: botTokenEnvelope,
            }),
          }),
        ),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ importId: "import-1", tokenEnvelope, botTokenEnvelope });
      expect(writes[0]?.data.botTokenEnvelope).toBeUndefined();
      expect(Redacted.value(opened.token)).toBe("xoxp-secret");
      expect(Redacted.value(opened.bot)).toBe("xoxb-secret");
    }),
  );

  it.effect("reseals a chat import bot token without a user token", () =>
    Effect.gen(function* () {
      const botTokenEnvelope = yield* sealOld(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encryptChatImportBotToken({
            importId: "import-2",
            token: Redacted.make("xoxb-only"),
          }),
        ),
      );

      const { writes } = yield* rotateTable(ChatImportTokens, {
        chatImportPrivate: [{ importId: "import-2", tokenEnvelope: null, botTokenEnvelope }],
      });
      const opened = yield* openNew(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.decryptChatImportBotToken({
            importId: "import-2",
            envelope: writtenString(writes[0], "botTokenEnvelope"),
          }),
        ),
      );

      expect(writes[0]?.data.tokenEnvelope).toBeUndefined();
      expect(Redacted.value(opened)).toBe("xoxb-only");
    }),
  );

  it.effect("reseals a Slack Connect bot token under its installation id", () =>
    Effect.gen(function* () {
      const tokenEnvelope = yield* sealOld(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encryptSlackConnectBotToken({
            installationId: "installation-1",
            token: Redacted.make("xoxb-connect"),
          }),
        ),
      );

      const { step, writes } = yield* rotateTable(SlackConnectBotTokens, {
        connectChatInstallationSecret: [{ installationId: "installation-1", tokenEnvelope }],
      });
      const opened = yield* openNew(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.decryptSlackConnectBotToken({
            installationId: "installation-1",
            envelope: writtenString(writes[0], "tokenEnvelope"),
          }),
        ),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ installationId: "installation-1", tokenEnvelope });
      expect(Object.keys(writes[0]?.data ?? {})).toEqual(["tokenEnvelope"]);
      expect(Redacted.value(opened)).toBe("xoxb-connect");
    }),
  );

  it.effect("reseals a Discord Connect webhook token under its peer id", () =>
    Effect.gen(function* () {
      const webhookTokenEnvelope = yield* sealOld(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.encryptDiscordConnectWebhookToken({
            peerId: "peer-1",
            token: Redacted.make("discord-webhook"),
          }),
        ),
      );

      const { step, writes } = yield* rotateTable(DiscordConnectWebhookTokens, {
        connectChatPeerSecret: [{ peerId: "peer-1", webhookTokenEnvelope }],
      });
      const opened = yield* openNew(
        Effect.flatMap(AgentEnvironmentEncryption, (encryption) =>
          encryption.decryptDiscordConnectWebhookToken({
            peerId: "peer-1",
            envelope: writtenString(writes[0], "webhookTokenEnvelope"),
          }),
        ),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ peerId: "peer-1", webhookTokenEnvelope });
      expect(Object.keys(writes[0]?.data ?? {})).toEqual(["webhookTokenEnvelope"]);
      expect(Redacted.value(opened)).toBe("discord-webhook");
    }),
  );

  it.effect("reseals an app's current and previous signing keys", () =>
    Effect.gen(function* () {
      const signingKeyEnvelope = yield* sealOld(
        sealAppSigningKey({ appId: "app-1", secret: Redacted.make("signing-current") }),
      );
      const previousSigningKeyEnvelope = yield* sealOld(
        sealAppSigningKey({ appId: "app-1", secret: Redacted.make("signing-previous") }),
      );

      const { step, writes } = yield* rotateTable(AppSigningKeys, {
        appSecret: [
          {
            appId: "app-1",
            signingKeyEnvelope,
            previousSigningKeyEnvelope,
            previousSigningKeyExpiresAt: new Date("2099-01-01T00:00:00.000Z"),
          },
        ],
      });
      const opened = yield* openNew(
        openAppSigningSecrets({
          appId: "app-1",
          signingKeyEnvelope: writtenString(writes[0], "signingKeyEnvelope"),
          previousSigningKeyEnvelope: writtenString(writes[0], "previousSigningKeyEnvelope"),
          previousSigningKeyExpiresAt: new Date("2099-01-01T00:00:00.000Z"),
        }),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({
        appId: "app-1",
        signingKeyEnvelope,
        previousSigningKeyEnvelope,
      });
      expect(opened.map(Redacted.value)).toEqual(["signing-current", "signing-previous"]);
    }),
  );

  it.effect("ignores an expired previous signing key that no configured key opens", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-10-21T00:00:00.000Z"));

      const signingKeyEnvelope = yield* sealOld(
        sealAppSigningKey({ appId: "app-1", secret: Redacted.make("signing-current") }),
      );
      const previousSigningKeyEnvelope = yield* withKeys(ONLY_STRAY)(
        sealAppSigningKey({ appId: "app-1", secret: Redacted.make("signing-stray") }),
      );
      const row = { appId: "app-1", signingKeyEnvelope, previousSigningKeyEnvelope };

      const expired = yield* rotateTable(AppSigningKeys, {
        appSecret: [{ ...row, previousSigningKeyExpiresAt: new Date("2026-10-20T00:00:00.000Z") }],
      });
      const live = yield* rotateTable(AppSigningKeys, {
        appSecret: [{ ...row, previousSigningKeyExpiresAt: new Date("2026-10-22T00:00:00.000Z") }],
      });

      expect(expired.step.tally).toEqual(ONE_RESEALED);
      expect(expired.writes[0]?.data.previousSigningKeyEnvelope).toBeUndefined();
      expect(live.step.tally).toEqual({ resealed: 0, raced: 0, current: 0, unreadable: 1 });
      expect(live.writes).toEqual([]);
    }),
  );

  it.effect("reseals an app env var under its app, environment and key", () =>
    Effect.gen(function* () {
      const binding = { appId: "app-1", environment: "Production" as const, key: "API_KEY" };
      const valueEnvelope = yield* sealOld(
        sealAppEnvVar({ ...binding, value: Redacted.make("env-var-secret") }),
      );

      const { step, writes } = yield* rotateTable(AppEnvVars, {
        appEnvVar: [{ id: "env-var-1", ...binding, valueEnvelope }],
      });
      const opened = yield* openNew(
        openAppEnvVar({ ...binding, envelope: writtenString(writes[0], "valueEnvelope") }),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ id: "env-var-1", valueEnvelope });
      expect(Redacted.value(opened)).toBe("env-var-secret");
    }),
  );

  it.effect("reseals sealed install config fields and keeps the plain ones", () =>
    Effect.gen(function* () {
      const settings = yield* sealOld(
        sealInstallConfigSecrets({
          installId: "install-1",
          config: INSTALL_CONFIG,
          secretKeys: ["apiKey"],
        }),
      );
      const updatedAt = new Date("2026-10-01T00:00:00.000Z");

      const { step, writes } = yield* rotateTable(AppInstallConfigs, {
        appInstallConfig: [{ installId: "install-1", settings, updatedAt }],
      });
      const written = yield* Schema.decodeUnknown(ReintersectAppJsonObjectSchema)(
        writes[0]?.data.settings,
      );
      const opened = yield* openNew(
        openInstallConfigSecrets({ installId: "install-1", config: written }),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ installId: "install-1", updatedAt });
      expect(written.region).toBe("eu");
      expect(opened).toEqual(INSTALL_CONFIG);
    }),
  );

  it.effect("reseals the install config an app.installed delivery carries", () =>
    Effect.gen(function* () {
      const config = yield* sealOld(
        sealInstallConfigSecrets({
          installId: "install-1",
          config: INSTALL_CONFIG,
          secretKeys: ["apiKey"],
        }),
      );
      const updatedAt = new Date("2026-10-01T00:00:00.000Z");
      const payload = { scopes: ["conversations:read"], config, version: 3 };

      const { step, writes } = yield* rotateTable(AppLifecycleDeliveries, {
        appDelivery: [
          { id: "delivery-1", installId: "install-1", payload, updatedAt },
          {
            id: "delivery-2",
            installId: "install-1",
            payload: { block: { id: "block-1", type: "card", version: 1 } },
            updatedAt,
          },
        ],
      });
      const opened = yield* openNew(
        openDeliveryDataSecrets({ installId: "install-1", data: writes[0]?.data.payload }),
      );

      expect(step.tally).toEqual({ resealed: 1, raced: 0, current: 1, unreadable: 0 });
      expect(writes).toHaveLength(1);
      expect(writes[0]?.where).toEqual({ id: "delivery-1", updatedAt });
      expect(opened).toEqual({
        scopes: ["conversations:read"],
        config: INSTALL_CONFIG,
        version: 3,
      });
    }),
  );

  it.effect("reseals an MCP connector's static client secret", () =>
    Effect.gen(function* () {
      const binding = { purpose: "mcp-connector-client-secret" as const, subject: ["connector-1"] };
      const staticClientSecretEnvelope = yield* sealOld(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.seal({ ...binding, value: Redacted.make("static-secret") }),
        ),
      );

      const { step, writes } = yield* rotateTable(McpConnectorClientSecrets, {
        mcpConnectorSecret: [{ connectorId: "connector-1", staticClientSecretEnvelope }],
      });
      const opened = yield* openNew(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.open({
            ...binding,
            envelope: writtenString(writes[0], "staticClientSecretEnvelope"),
          }),
        ),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ connectorId: "connector-1", staticClientSecretEnvelope });
      expect(Redacted.value(opened)).toBe("static-secret");
    }),
  );

  it.effect("reseals an MCP connection credential under its connector and member", () =>
    Effect.gen(function* () {
      const binding = {
        purpose: "mcp-connection-credential" as const,
        subject: ["connector-1", "member-1"],
      };
      const credentialEnvelope = yield* sealOld(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.seal({ ...binding, value: Redacted.make('{"accessToken":"mcp"}') }),
        ),
      );

      const { step, writes } = yield* rotateTable(McpConnectionCredentials, {
        mcpConnectionSecret: [
          {
            connectionId: "connection-1",
            credentialEnvelope,
            connection: { connectorId: "connector-1", memberId: "member-1" },
          },
        ],
      });
      const opened = yield* openNew(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.open({ ...binding, envelope: writtenString(writes[0], "credentialEnvelope") }),
        ),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ connectionId: "connection-1", credentialEnvelope });
      expect(Redacted.value(opened)).toBe('{"accessToken":"mcp"}');
    }),
  );

  it.effect("reseals an MCP client registration secret under its issuer and client id", () =>
    Effect.gen(function* () {
      const binding = {
        purpose: "mcp-registration-client-secret" as const,
        subject: ["https://issuer.test", "client-1"],
      };
      const clientSecretEnvelope = yield* sealOld(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.seal({ ...binding, value: Redacted.make("dcr-secret") }),
        ),
      );

      const { step, writes } = yield* rotateTable(McpClientRegistrations, {
        mcpClientRegistration: [
          {
            id: "registration-1",
            issuer: "https://issuer.test",
            clientId: "client-1",
            clientSecretEnvelope,
          },
        ],
      });
      const opened = yield* openNew(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.open({
            ...binding,
            envelope: writtenString(writes[0], "clientSecretEnvelope"),
          }),
        ),
      );

      expect(step.tally).toEqual(ONE_RESEALED);
      expect(writes[0]?.where).toEqual({ id: "registration-1", clientSecretEnvelope });
      expect(Redacted.value(opened)).toBe("dcr-secret");
    }),
  );

  it.effect("reseals workspace GitHub and Linear tokens under the workspace binding", () =>
    Effect.gen(function* () {
      const github = yield* sealOld(
        sealIntegrationSecrets(
          { tier: "workspace", ownerId: "org-1", provider: "Github" },
          { accessToken: "ghs_workspace" },
        ),
      );
      const linear = yield* sealOld(
        sealIntegrationSecrets(
          { tier: "workspace", ownerId: "org-1", provider: "Linear" },
          { accessToken: "lin_access", refreshToken: "lin_refresh" },
        ),
      );
      const integration = { organizationId: "org-1" };

      const githubRun = yield* rotateTable(WorkspaceGithubTokens, {
        workspaceGithubIntegrationAuth: [{ id: "github-1", ...github, integration }],
      });
      const linearRun = yield* rotateTable(WorkspaceLinearTokens, {
        workspaceLinearIntegrationAuth: [{ id: "linear-1", ...linear, integration }],
      });
      const opened = yield* openNew(
        Effect.all({
          github: openIntegrationSecrets(
            { tier: "workspace", ownerId: "org-1", provider: "Github" },
            { accessToken: writtenString(githubRun.writes[0], "accessToken") },
          ),
          linear: openIntegrationSecrets(
            { tier: "workspace", ownerId: "org-1", provider: "Linear" },
            {
              accessToken: writtenString(linearRun.writes[0], "accessToken"),
              refreshToken: writtenString(linearRun.writes[0], "refreshToken"),
            },
          ),
        }),
      );

      expect(githubRun.step.tally).toEqual(ONE_RESEALED);
      expect(linearRun.step.tally).toEqual(ONE_RESEALED);
      expect(linearRun.writes[0]?.where).toEqual({ id: "linear-1", ...linear });
      expect(opened.github.accessToken).toBe("ghs_workspace");
      expect(opened.linear).toEqual({ accessToken: "lin_access", refreshToken: "lin_refresh" });
    }),
  );

  it.effect("reseals a sealed Granola token and leaves a legacy plaintext column as it is", () =>
    Effect.gen(function* () {
      const sealed = yield* sealOld(
        sealIntegrationSecrets(
          { tier: "workspace", ownerId: "org-1", provider: "Granola" },
          { accessToken: "grn_access" },
        ),
      );

      const { step, writes } = yield* rotateTable(WorkspaceGranolaTokens, {
        workspaceGranolaIntegrationAuth: [
          {
            id: "granola-1",
            accessToken: sealed.accessToken,
            webhookSecret: "whsec_plaintext",
            integration: { organizationId: "org-1" },
          },
          {
            id: "granola-2",
            accessToken: "grn_plaintext",
            webhookSecret: null,
            integration: { organizationId: "org-2" },
          },
        ],
      });
      const opened = yield* openNew(
        openIntegrationSecrets(
          { tier: "workspace", ownerId: "org-1", provider: "Granola" },
          {
            accessToken: writtenString(writes[0], "accessToken"),
            webhookSecret: writtenString(writes[0], "webhookSecret"),
          },
        ),
      );

      expect(step.tally).toEqual({ resealed: 1, raced: 0, current: 1, unreadable: 0 });
      expect(writes).toHaveLength(1);
      expect(writes[0]?.data.webhookSecret).toBe("whsec_plaintext");
      expect(opened).toEqual({ accessToken: "grn_access", webhookSecret: "whsec_plaintext" });
    }),
  );

  it.effect("reseals member GitHub and Linear tokens under the member binding", () =>
    Effect.gen(function* () {
      const github = yield* sealOld(
        sealIntegrationSecrets(
          { tier: "member", ownerId: "member-1", provider: "Github" },
          { accessToken: "ghu_access", refreshToken: "ghr_refresh" },
        ),
      );
      const linear = yield* sealOld(
        sealIntegrationSecrets(
          { tier: "member", ownerId: "member-1", provider: "Linear" },
          { accessToken: "lin_member", refreshToken: "lin_member_refresh" },
        ),
      );
      const connection = { memberId: "member-1" };

      const githubRun = yield* rotateTable(MemberGithubTokens, {
        githubIntegrationAuth: [{ id: "github-1", ...github, connection }],
      });
      const linearRun = yield* rotateTable(MemberLinearTokens, {
        linearIntegrationAuth: [{ id: "linear-1", ...linear, connection }],
      });
      const opened = yield* openNew(
        Effect.all({
          github: openIntegrationSecrets(
            { tier: "member", ownerId: "member-1", provider: "Github" },
            {
              accessToken: writtenString(githubRun.writes[0], "accessToken"),
              refreshToken: writtenString(githubRun.writes[0], "refreshToken"),
            },
          ),
          linear: openIntegrationSecrets(
            { tier: "member", ownerId: "member-1", provider: "Linear" },
            {
              accessToken: writtenString(linearRun.writes[0], "accessToken"),
              refreshToken: writtenString(linearRun.writes[0], "refreshToken"),
            },
          ),
        }),
      );

      expect(githubRun.step.tally).toEqual(ONE_RESEALED);
      expect(linearRun.step.tally).toEqual(ONE_RESEALED);
      expect(opened.github).toEqual({ accessToken: "ghu_access", refreshToken: "ghr_refresh" });
      expect(opened.linear).toEqual({
        accessToken: "lin_member",
        refreshToken: "lin_member_refresh",
      });
    }),
  );

  it("lists every sealed table once", () => {
    const tables = SEALED_TABLES.map(({ table }) => table);

    expect(new Set(tables).size).toBe(tables.length);
    expect(tables).toHaveLength(17);
  });
});
