import { RateLimiter } from "@effect/experimental";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { DiscordApi } from "@reintersect/effect/services";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Layer, Option } from "effect";
import { readOnlyUrl } from "#connect/link";
import { seedSlackInvite } from "#connect/slackTestFixtures";
import { acceptDiscordInteraction, answerDiscordInteraction } from "./interactions";
import {
  connectDiscordChannel,
  DISCORD_BOT_USER_ID,
  DiscordConnectTestLayer,
  seedDiscordGuild,
} from "./testFixtures";

const CIRCLE_NAME = "Launch partners";

const GRACE_DISCORD_ID = "1290442937658187856";

const InteractionsTestLayer = Layer.mergeAll(
  DiscordConnectTestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const seedConnectedLaunch = Effect.gen(function* () {
  const db = yield* PrismaService;
  const emulator = yield* DiscordEmulator;

  const scenario = yield* seedDiscordGuild;
  const invite = yield* seedSlackInvite;
  const peer = yield* connectDiscordChannel({
    connectionId: invite.connectionId,
    inviteToken: invite.token,
    installerId: scenario.ada.id,
    guildId: scenario.guild.id,
    channelId: scenario.channels.launch.id,
  });
  const moderators = yield* emulator.seedRole({
    guildId: scenario.guild.id,
    name: "Moderators",
    permissions: DiscordApi.PermissionFlagsBits.ManageGuild,
  });
  const graceUser = yield* emulator.seedUser({ username: "grace", id: GRACE_DISCORD_ID });
  const grace = yield* emulator.seedMember({ guildId: scenario.guild.id, userId: graceUser.id });
  const linus = yield* emulator.seedMember({
    guildId: scenario.guild.id,
    username: "linus",
    roleIds: [moderators.id],
  });
  const organization = yield* db.organization.findUniqueOrThrow({
    where: { id: REINTERSECT_ORG_ID },
  });

  return {
    ...scenario,
    invite,
    peer,
    grace,
    linus,
    names: { workspace: organization.name, circle: CIRCLE_NAME },
    link: readOnlyUrl({ id: invite.connectionId, secret: { linkNonce: invite.linkNonce } }),
  };
});

interface CommandOptions {
  readonly as: string;
  readonly channelId: string;
  readonly subcommand: string;
}

const runCommand = ({ as, channelId, subcommand }: CommandOptions) =>
  Effect.gen(function* () {
    const emulator = yield* DiscordEmulator;

    const issued = yield* emulator.interaction({
      kind: "command",
      as,
      channelId,
      name: "reintersect",
      options: [{ name: subcommand, type: DiscordApi.ApplicationCommandOptionType.Subcommand }],
    });
    const { ack, accepted } = yield* acceptDiscordInteraction(issued.request);

    yield* Effect.transposeMapOption(accepted, answerDiscordInteraction);

    return { ack, token: issued.token };
  });

interface ClickOptions {
  readonly as: string;
  readonly channelId: string;
  readonly customId: string;
}

const click = ({ as, channelId, customId }: ClickOptions) =>
  Effect.gen(function* () {
    const emulator = yield* DiscordEmulator;

    const issued = yield* emulator.interaction({
      kind: "component",
      as,
      channelId,
      customId,
      messageId: "1300000000000000001",
    });
    const { ack, accepted } = yield* acceptDiscordInteraction(issued.request);

    yield* Effect.transposeMapOption(accepted, answerDiscordInteraction);

    return { ack, token: issued.token };
  });

interface EditedReply {
  readonly content?: string;
  readonly components?: ReadonlyArray<unknown>;
  readonly allowed_mentions?: unknown;
}

const editsFor = (token: string) =>
  Effect.gen(function* () {
    const emulator = yield* DiscordEmulator;

    const responses = yield* emulator.interactionResponses;

    return Array.filterMap(responses, (response) =>
      response.kind === "edit" && response.token === token
        ? Option.some(response.body as EditedReply)
        : Option.none(),
    );
  });

const capturedEvents = (event: string) =>
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.map(Array.filter((capture) => capture.event === event)),
  );

const forgetJobs = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map(Array.filter(({ jobId }) => jobId === "connect-chat-forget-person")),
);

const peerStatus = (peerId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peerId } }),
  ).pipe(Effect.map(({ status }) => status));

const DEFERRED_REPLY = { type: 5, data: { flags: 64 } };

const DEFERRED_UPDATE = { type: 6 };

const NO_MENTIONS = { parse: [] };

const helpList = [
  m.connect_chat_help_status(),
  m.connect_chat_help_link(),
  m.connect_chat_help_disconnect(),
  m.connect_chat_help_forget_me(),
  m.connect_chat_help_help(),
].join("\n");

describe("acceptDiscordInteraction", () => {
  it.effect("answers Discord's ping without any follow-up", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const issued = yield* emulator.interaction({ kind: "ping" });
      const { ack, accepted } = yield* acceptDiscordInteraction(issued.request);

      expect(ack).toStrictEqual({ type: 1 });
      expect(accepted).toStrictEqual(Option.none());
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("rejects an interaction whose signature does not verify", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { ada, channels } = yield* seedConnectedLaunch;
      const issued = yield* emulator.interaction({
        kind: "command",
        as: ada.id,
        channelId: channels.launch.id,
        name: "reintersect",
        options: [{ name: "disconnect", type: 1 }],
      });
      const forged = HttpServerRequest.fromWeb(
        new Request("https://api.reintersect.test/connect/discord/interactions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-signature-ed25519": "00".repeat(64),
            "x-signature-timestamp": issued.request.headers["x-signature-timestamp"] ?? "",
          },
          body: JSON.stringify(issued.payload),
        }),
      );

      const exit = yield* Effect.exit(acceptDiscordInteraction(forged));

      expect(exit.toString()).toContain("WebhookSignatureError");
      expect(exit.toString()).toContain("SignatureMismatch");
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("rate limits interactions per Discord server", () =>
    Effect.gen(function* () {
      const { grace, channels } = yield* seedConnectedLaunch;

      const answers = yield* Effect.forEach(
        Array.makeBy(31, () => undefined),
        () => runCommand({ as: grace.id, channelId: channels.news.id, subcommand: "help" }),
      );

      expect(answers.slice(0, 30).every(({ ack }) => ack.type === 5)).toBe(true);
      expect(answers.at(-1)?.ack).toStrictEqual({
        type: 4,
        data: {
          content: m.connect_discord_command_rate_limited(),
          flags: 64,
          allowed_mentions: NO_MENTIONS,
        },
      });
      expect(yield* editsFor(answers.at(-1)?.token ?? "")).toStrictEqual([]);
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );
});

describe("answerDiscordInteraction commands", () => {
  it.effect("defers, then answers help with the command list and records the use", () =>
    Effect.gen(function* () {
      const { grace, channels, invite, names } = yield* seedConnectedLaunch;

      const { ack, token } = yield* runCommand({
        as: grace.id,
        channelId: channels.launch.id,
        subcommand: "help",
      });

      expect(ack).toStrictEqual(DEFERRED_REPLY);
      expect(yield* editsFor(token)).toStrictEqual([
        {
          content: `${m.connect_chat_connected(names)} ${m.connect_chat_connected_explainer()}\n\n${helpList}`,
          components: [],
          allowed_mentions: NO_MENTIONS,
        },
      ]);

      const [used, ...rest] = yield* capturedEvents("connect_chat_command_used");

      expect(rest).toStrictEqual([]);
      expect(used?.properties).toMatchObject({
        target_connection_id: invite.connectionId,
        provider: "discord",
        command: "help",
      });
      expect(used?.distinctId).toMatch(/^connect-discord:[0-9a-f]{64}$/);
      expect(used?.properties?.user_id).toBe(used?.distinctId);
      expect(JSON.stringify(used)).not.toContain(JSON.stringify(grace.id));
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("reports the connection with the read-only link button", () =>
    Effect.gen(function* () {
      const { grace, channels, names, link } = yield* seedConnectedLaunch;

      const { token } = yield* runCommand({
        as: grace.id,
        channelId: channels.launch.id,
        subcommand: "status",
      });
      const [status] = yield* editsFor(token);

      expect(status?.content).toContain(m.connect_chat_connected(names));
      expect(status?.content).toContain(m.connect_chat_status_no_others());
      expect(status?.content).toMatch(/Connected since <t:\d+:D>\./);
      expect(status?.components).toStrictEqual([
        {
          type: 1,
          components: [{ type: 2, style: 5, label: m.connect_chat_link_label(), url: link }],
        },
      ]);
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("hands out the read-only link, also from a thread in the connected channel", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { ada, grace, channels, names, link } = yield* seedConnectedLaunch;
      const thread = yield* emulator.seedThread({
        parentId: channels.launch.id,
        name: "Kickoff",
        ownerId: ada.id,
      });

      const { token } = yield* runCommand({
        as: grace.id,
        channelId: thread.id,
        subcommand: "link",
      });

      expect(yield* editsFor(token)).toStrictEqual([
        {
          content: m.connect_chat_link_intro(names),
          components: [
            {
              type: 1,
              components: [{ type: 2, style: 5, label: m.connect_chat_link_label(), url: link }],
            },
          ],
          allowed_mentions: NO_MENTIONS,
        },
      ]);
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("asks to confirm disconnect and forget-me with buttons bound to the peer", () =>
    Effect.gen(function* () {
      const { grace, channels, peer, names } = yield* seedConnectedLaunch;

      const disconnect = yield* runCommand({
        as: grace.id,
        channelId: channels.launch.id,
        subcommand: "disconnect",
      });
      const forget = yield* runCommand({
        as: grace.id,
        channelId: channels.launch.id,
        subcommand: "forget-me",
      });

      expect(yield* editsFor(disconnect.token)).toStrictEqual([
        {
          content: `${m.connect_chat_disconnect_confirm(names)}\n\n${m.connect_discord_command_disconnect_effects(names)}`,
          components: [
            {
              type: 1,
              components: [
                {
                  type: 2,
                  style: 4,
                  label: m.common_actions_disconnect(),
                  custom_id: `connect_disconnect_confirm:${peer.id}`,
                },
                {
                  type: 2,
                  style: 2,
                  label: m.common_actions_cancel(),
                  custom_id: "connect_disconnect_cancel",
                },
              ],
            },
          ],
          allowed_mentions: NO_MENTIONS,
        },
      ]);
      expect(yield* editsFor(forget.token)).toMatchObject([
        {
          content: `${m.connect_chat_forget_confirm()}\n\n${m.connect_chat_forget_effects()}`,
          components: [
            {
              type: 1,
              components: [
                {
                  style: 4,
                  label: m.connect_chat_forget_button(),
                  custom_id: `connect_forget_confirm:${peer.id}`,
                },
                { style: 2, custom_id: "connect_forget_cancel" },
              ],
            },
          ],
        },
      ]);
      expect(
        Array.map(
          yield* capturedEvents("connect_chat_command_used"),
          ({ properties }) => properties?.command,
        ),
      ).toStrictEqual(["disconnect", "forget_me"]);
      expect(yield* peerStatus(peer.id)).toBe("active");
      expect(yield* forgetJobs).toStrictEqual([]);
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("answers a channel that is not connected without recording usage", () =>
    Effect.gen(function* () {
      const { grace, channels } = yield* seedConnectedLaunch;

      const { token } = yield* runCommand({
        as: grace.id,
        channelId: channels.news.id,
        subcommand: "status",
      });

      expect(yield* editsFor(token)).toStrictEqual([
        {
          content: `${m.connect_chat_not_connected()}\n\n${helpList}`,
          components: [],
          allowed_mentions: NO_MENTIONS,
        },
      ]);
      expect(yield* capturedEvents("connect_chat_command_used")).toStrictEqual([]);
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );
});

describe("answerDiscordInteraction components", () => {
  it.effect("refuses a disconnect from someone without Manage Server and names the installer", () =>
    Effect.gen(function* () {
      const { ada, grace, channels, peer } = yield* seedConnectedLaunch;

      const { ack, token } = yield* click({
        as: grace.id,
        channelId: channels.launch.id,
        customId: `connect_disconnect_confirm:${peer.id}`,
      });

      expect(ack).toStrictEqual(DEFERRED_UPDATE);
      expect(yield* editsFor(token)).toStrictEqual([
        {
          content: m.connect_discord_command_disconnect_refused({ installer: `<@${ada.id}>` }),
          components: [],
          allowed_mentions: NO_MENTIONS,
        },
      ]);
      expect(yield* peerStatus(peer.id)).toBe("active");
      expect(yield* capturedEvents("circle_connection_disconnected")).toStrictEqual([]);
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("lets Manage Server disconnect through the shared Discord disconnect path", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { linus, guild, channels, peer, invite, names } = yield* seedConnectedLaunch;

      const { token } = yield* click({
        as: linus.id,
        channelId: channels.launch.id,
        customId: `connect_disconnect_confirm:${peer.id}`,
      });

      const disconnected = yield* db.teamConnectionPeer.findUniqueOrThrow({
        where: { id: peer.id },
        include: { chatInstallation: true },
      });

      expect(yield* editsFor(token)).toStrictEqual([
        {
          content: m.connect_discord_command_disconnect_done(names),
          components: [],
          allowed_mentions: NO_MENTIONS,
        },
      ]);
      expect(disconnected).toMatchObject({
        status: "disconnected",
        statusReason: "disconnected_by_peer",
        chatInstallation: { status: "revoked" },
      });
      expect(yield* emulator.webhooks(channels.launch.id)).toStrictEqual([]);
      expect(
        Array.filter(
          yield* emulator.members(guild.id),
          ({ userId }) => userId === DISCORD_BOT_USER_ID,
        ),
      ).toStrictEqual([]);
      expect(yield* capturedEvents("circle_connection_disconnected")).toMatchObject([
        {
          properties: {
            target_connection_id: invite.connectionId,
            by: "peer",
            peer_kind: "discord",
            reason: "manual",
          },
        },
      ]);
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("lets the installer disconnect without Manage Server", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { grace, channels, peer } = yield* seedConnectedLaunch;

      yield* db.connectChatInstallation.update({
        where: { id: peer.chatInstallationId ?? "" },
        data: { installedByExternalUserId: grace.id },
      });
      yield* click({
        as: grace.id,
        channelId: channels.launch.id,
        customId: `connect_disconnect_confirm:${peer.id}`,
      });

      expect(yield* peerStatus(peer.id)).toBe("disconnected");
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("cancels a disconnect without changing anything", () =>
    Effect.gen(function* () {
      const { grace, channels, peer } = yield* seedConnectedLaunch;

      const { token } = yield* click({
        as: grace.id,
        channelId: channels.launch.id,
        customId: "connect_disconnect_cancel",
      });

      expect(yield* editsFor(token)).toMatchObject([
        { content: m.connect_chat_disconnect_cancelled(), components: [] },
      ]);
      expect(yield* peerStatus(peer.id)).toBe("active");
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("queues forgetting the person who confirmed forget-me and records it", () =>
    Effect.gen(function* () {
      const { grace, channels, peer, invite } = yield* seedConnectedLaunch;

      const { ack, token } = yield* click({
        as: grace.id,
        channelId: channels.launch.id,
        customId: `connect_forget_confirm:${peer.id}`,
      });

      expect(ack).toStrictEqual(DEFERRED_UPDATE);
      expect(yield* editsFor(token)).toMatchObject([
        { content: m.connect_chat_forget_queued(), components: [] },
      ]);
      expect(yield* forgetJobs).toMatchObject([
        { payload: { peerId: peer.id, externalUserId: grace.id }, options: { attempts: 4 } },
      ]);
      expect(yield* capturedEvents("connect_chat_forget_me_used")).toMatchObject([
        { properties: { target_connection_id: invite.connectionId, provider: "discord" } },
      ]);
      expect(yield* peerStatus(peer.id)).toBe("active");
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );

  it.effect("never forgets anyone from a click in another channel", () =>
    Effect.gen(function* () {
      const { grace, channels, peer } = yield* seedConnectedLaunch;

      const { token } = yield* click({
        as: grace.id,
        channelId: channels.news.id,
        customId: `connect_forget_confirm:${peer.id}`,
      });

      expect(yield* editsFor(token)).toMatchObject([
        { content: `${m.connect_chat_not_connected()}\n\n${helpList}` },
      ]);
      expect(yield* forgetJobs).toStrictEqual([]);
      expect(yield* capturedEvents("connect_chat_forget_me_used")).toStrictEqual([]);
    }).pipe(Effect.provide(InteractionsTestLayer)),
  );
});
