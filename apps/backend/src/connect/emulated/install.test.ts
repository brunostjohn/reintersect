import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption } from "@reintersect/effect/services";
import {
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_TEAM,
  SlackEmulator,
} from "@reintersect/effect/test/slackEmulator";
import { Array, Effect, Option, Redacted } from "effect";
import { listInstallChannels } from "#connect/slackChannels";
import { seedSlackInvite } from "#connect/slackTestFixtures";
import { connectLaunchChannel, EmulatedConnectLayer, installFromInvite } from "./fixtures";

describe("Slack install against the emulator", () => {
  it.live("stores the bot installation Slack granted through the consent page", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* SlackEmulator;
      const encryption = yield* AgentEnvironmentEncryption;

      const invite = yield* seedSlackInvite;
      const nonce = yield* installFromInvite(invite.token);
      const installation = yield* db.connectChatInstallation.findFirstOrThrow({
        where: { externalWorkspaceId: SLACK_EMULATOR_TEAM.id },
        include: { secret: true },
      });
      const token = yield* encryption.decryptSlackConnectBotToken({
        installationId: installation.id,
        envelope: installation.secret?.tokenEnvelope ?? "",
      });

      expect(nonce).not.toBe("");
      expect(installation).toMatchObject({
        provider: "slack",
        status: "pendingChannel",
        externalWorkspaceName: SLACK_EMULATOR_TEAM.name,
        externalWorkspaceDomain: SLACK_EMULATOR_TEAM.domain,
        appId: SLACK_EMULATOR_CONNECT_APP.appId,
        botUserId: SLACK_EMULATOR_CONNECT_APP.botUserId,
        installedByExternalUserId: emulator.people.ada.id,
      });
      expect(yield* emulator.tokenActive(Redacted.value(token))).toBe(true);
    }).pipe(Effect.provide(EmulatedConnectLayer)),
  );

  it.live("offers the public channels and leaves out private ones the bot is not in", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const invite = yield* seedSlackInvite;
      const nonce = yield* installFromInvite(invite.token);
      const picker = yield* listInstallChannels({ nonce });
      const ids = Array.map(picker.channels, ({ id }) => id);

      expect(picker.installation.slackTeamName).toBe(SLACK_EMULATOR_TEAM.name);
      expect(ids).toContain(emulator.channels.launch);
      expect(ids).not.toContain(emulator.channels.secret);
    }).pipe(Effect.provide(EmulatedConnectLayer)),
  );

  it.live("joins the chosen channel and pins the connect notice there", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* SlackEmulator;

      const connected = yield* connectLaunchChannel;
      const channelId = emulator.channels.launch;
      const history = yield* emulator.history(channelId);
      const notice = Option.getOrThrow(
        Array.findFirst(history, ({ user }) => user === SLACK_EMULATOR_CONNECT_APP.botUserId),
      );
      const installation = yield* db.connectChatInstallation.findFirstOrThrow({
        where: { externalWorkspaceId: SLACK_EMULATOR_TEAM.id },
      });

      expect(connected.channelName).toBe("launch");
      expect(connected.peer).toMatchObject({
        status: "active",
        chatChannelId: channelId,
        chatChannelName: "launch",
        chatNoticeMessageId: notice.ts,
        chatInstallationId: installation.id,
      });
      expect(installation.status).toBe("active");
      expect(yield* emulator.members(channelId)).toContain(SLACK_EMULATOR_CONNECT_APP.botUserId);
      expect(notice.text).toContain(connected.readOnlyUrl);
      expect(yield* emulator.pins(channelId)).toEqual([notice.ts]);
    }).pipe(Effect.provide(EmulatedConnectLayer)),
  );
});
