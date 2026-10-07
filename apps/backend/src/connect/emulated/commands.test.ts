import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption } from "@reintersect/effect/services";
import {
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_TEAM,
  SlackEmulator,
} from "@reintersect/effect/test/slackEmulator";
import { Array, Effect, Layer, Option, Redacted } from "effect";
import { SLACK_DISCONNECT_CONFIRM_ACTION } from "#connect/slackBlocks";
import { handleSlackCommand } from "#connect/slackCommands";
import { acceptSlackInteraction, answerSlackInteraction } from "#connect/slackInteractions";
import {
  connectLaunchChannel,
  EmulatedConnectLayer,
  signedSlackRequest,
  slashCommand,
} from "./fixtures";

const CommandsLayer = Layer.mergeAll(
  EmulatedConnectLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

interface ClickOptions {
  readonly userId: string;
  readonly channelId: string;
  readonly responseUrl: string;
  readonly value: string;
}

const clickDisconnect = ({ userId, channelId, responseUrl, value }: ClickOptions) =>
  Effect.gen(function* () {
    const request = yield* signedSlackRequest({
      path: "/connect/slack/interactions",
      fields: {
        payload: JSON.stringify({
          type: "block_actions",
          api_app_id: SLACK_EMULATOR_CONNECT_APP.appId,
          team: { id: SLACK_EMULATOR_TEAM.id, domain: SLACK_EMULATOR_TEAM.domain },
          user: { id: userId, team_id: SLACK_EMULATOR_TEAM.id },
          channel: { id: channelId, name: "launch" },
          container: { type: "message", is_ephemeral: true },
          trigger_id: "trigger-2",
          response_url: responseUrl,
          actions: [
            {
              type: "button",
              action_id: SLACK_DISCONNECT_CONFIRM_ACTION,
              block_id: "actions",
              value,
              action_ts: "1790000000.000100",
            },
          ],
        }),
      },
    });
    const accepted = yield* acceptSlackInteraction(request);

    yield* Effect.transposeMapOption(accepted, answerSlackInteraction);

    return accepted;
  });

const buttonValues = (blocks: ReadonlyArray<unknown>) =>
  JSON.stringify(blocks).match(/"value":"[^"]+"/g) ?? [];

const botTokenOf = (installationId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const encryption = yield* AgentEnvironmentEncryption;

    const secret = yield* db.connectChatInstallationSecret.findUniqueOrThrow({
      where: { installationId },
    });

    return Redacted.value(
      yield* encryption.decryptSlackConnectBotToken({
        installationId,
        envelope: secret.tokenEnvelope,
      }),
    );
  });

describe("Slack commands and interactions against the emulator", () => {
  it.live("answers status and link in the connected channel only for the asker", () =>
    Effect.gen(function* () {
      const emulator = yield* SlackEmulator;

      const { readOnlyUrl } = yield* connectLaunchChannel;
      const channelId = emulator.channels.launch;
      const userId = emulator.people.grace.id;
      const status = yield* handleSlackCommand(
        yield* slashCommand({ channelId, userId, text: "status" }),
      );
      const link = yield* handleSlackCommand(
        yield* slashCommand({ channelId, userId, text: "link" }),
      );
      const elsewhere = yield* handleSlackCommand(
        yield* slashCommand({ channelId: emulator.channels.secret, userId, text: "link" }),
      );

      expect(status.response_type).toBe("ephemeral");
      expect(JSON.stringify(status.blocks)).toContain(readOnlyUrl);
      expect(link.response_type).toBe("ephemeral");
      expect(JSON.stringify(link.blocks)).toContain(readOnlyUrl);
      expect(elsewhere.response_type).toBe("ephemeral");
      expect(JSON.stringify(elsewhere)).not.toContain(readOnlyUrl);
    }).pipe(Effect.provide(CommandsLayer)),
  );

  it.live("disconnects from Slack: answers the click, pins the final notice and revokes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* SlackEmulator;

      const { peer } = yield* connectLaunchChannel;
      const channelId = emulator.channels.launch;
      const installationId = peer.chatInstallationId ?? "";
      const botToken = yield* botTokenOf(installationId);
      const confirm = yield* handleSlackCommand(
        yield* slashCommand({ channelId, userId: emulator.people.ada.id, text: "disconnect" }),
      );
      const accepted = yield* clickDisconnect({
        userId: emulator.people.ada.id,
        channelId,
        responseUrl: emulator.responseUrl("disconnect-ada"),
        value: peer.id,
      });
      const history = yield* emulator.history(channelId);
      const fromBot = Array.filter(
        history,
        ({ user }) => user === SLACK_EMULATOR_CONNECT_APP.botUserId,
      );
      const finalNotice = Option.getOrThrow(Array.last(fromBot));
      const responses = yield* emulator.responses;

      expect(buttonValues(confirm.blocks)).toContain(`"value":"${peer.id}"`);
      expect(Option.isSome(accepted)).toBe(true);
      expect(responses).toMatchObject([
        { id: "disconnect-ada", body: { response_type: "ephemeral", replace_original: true } },
      ]);
      expect(fromBot.map(({ ts }) => ts)).toEqual([peer.chatNoticeMessageId, finalNotice.ts]);
      expect(yield* emulator.pins(channelId)).toEqual([finalNotice.ts]);
      expect(yield* emulator.tokenActive(botToken)).toBe(false);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "disconnected", chatNoticeMessageId: finalNotice.ts });
      expect(
        yield* db.connectChatInstallation.findUniqueOrThrow({ where: { id: installationId } }),
      ).toMatchObject({ status: "revoked" });
    }).pipe(Effect.provide(CommandsLayer)),
  );

  it.live("refuses a disconnect from someone who neither installed it nor administers Slack", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* SlackEmulator;

      const { peer } = yield* connectLaunchChannel;
      const channelId = emulator.channels.launch;
      const botToken = yield* botTokenOf(peer.chatInstallationId ?? "");

      yield* clickDisconnect({
        userId: emulator.people.linus.id,
        channelId,
        responseUrl: emulator.responseUrl("disconnect-linus"),
        value: peer.id,
      });

      expect(yield* emulator.responses).toMatchObject([
        { id: "disconnect-linus", body: { response_type: "ephemeral", replace_original: true } },
      ]);
      expect(JSON.stringify(yield* emulator.responses)).toContain(`<@${emulator.people.ada.id}>`);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } }),
      ).toMatchObject({ status: "active" });
      expect(yield* emulator.pins(channelId)).toEqual([peer.chatNoticeMessageId]);
      expect(yield* emulator.tokenActive(botToken)).toBe(true);
    }).pipe(Effect.provide(CommandsLayer)),
  );
});
