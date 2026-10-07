import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { Effect, Option } from "effect";
import { rotateLink } from "#connect/link";
import { seedSlackInvite } from "#connect/slackTestFixtures";
import { BRUNO_PAID } from "#connect/testFixtures";
import { refreshDiscordConnectNotices } from "./refresh";
import {
  connectDiscordChannel,
  DiscordConnectTestLayer,
  postedMessages,
  seedDiscordGuild,
} from "./testFixtures";

const linkButton = (url: string) => [{ type: 1, components: [{ type: 2, style: 5, url }] }];

const connectChannel = (pick: "launch" | "ideas") =>
  Effect.gen(function* () {
    const scenario = yield* seedDiscordGuild;
    const invite = yield* seedSlackInvite;

    const peer = yield* connectDiscordChannel({
      connectionId: invite.connectionId,
      inviteToken: invite.token,
      installerId: scenario.ada.id,
      guildId: scenario.guild.id,
      channelId: scenario.channels[pick].id,
    });

    return { ...scenario, invite, peer, noticeId: peer.chatNoticeMessageId ?? "" };
  });

describe("refreshDiscordConnectNotices", () => {
  it.effect("puts the rotated link on the pinned notice and keeps it pinned", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channels, invite, noticeId } = yield* connectChannel("launch");

      const { readOnlyUrl } = yield* rotateLink({
        connectionId: invite.connectionId,
        paid: BRUNO_PAID,
      });

      yield* refreshDiscordConnectNotices({ connectionId: invite.connectionId, readOnlyUrl });

      expect(Option.getOrNull(yield* emulator.message(channels.launch.id, noticeId))).toMatchObject(
        {
          components: linkButton(readOnlyUrl),
          pinned: true,
        },
      );
      expect(yield* postedMessages(channels.launch.id)).toHaveLength(1);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("posts and pins a new notice when someone deleted the old one", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channels, invite, peer, noticeId } = yield* connectChannel("launch");

      yield* emulator.remove({ channelId: channels.launch.id, messageId: noticeId });

      const { readOnlyUrl } = yield* rotateLink({
        connectionId: invite.connectionId,
        paid: BRUNO_PAID,
      });

      yield* refreshDiscordConnectNotices({ connectionId: invite.connectionId, readOnlyUrl });

      const [notice] = yield* postedMessages(channels.launch.id);
      const refreshed = yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: peer.id } });

      expect(notice).toMatchObject({ components: linkButton(readOnlyUrl), pinned: true });
      expect(refreshed.chatNoticeMessageId).toBe(notice?.id);
      expect(refreshed.chatCursorMessageId).toBe(noticeId);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("edits the forum notice post in place", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channels, invite, noticeId } = yield* connectChannel("ideas");

      const { readOnlyUrl } = yield* rotateLink({
        connectionId: invite.connectionId,
        paid: BRUNO_PAID,
      });

      yield* refreshDiscordConnectNotices({ connectionId: invite.connectionId, readOnlyUrl });

      expect(Option.getOrNull(yield* emulator.message(noticeId, noticeId))).toMatchObject({
        components: linkButton(readOnlyUrl),
      });
      expect(yield* emulator.threads(channels.ideas.id)).toHaveLength(1);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );
});
