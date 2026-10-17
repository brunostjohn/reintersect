import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { ConnectDisabledError } from "@reintersect/effect/errors";
import { connectJoinPath, connectJoinUrl } from "@reintersect/effect/schema";
import { CONNECT_BOT_PERMISSIONS } from "@reintersect/effect/services";
import { revokeChatInstallation } from "@reintersect/effect/services/connect";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { appUrl, shareUrl } from "@reintersect/effect/utils";
import { Array, Effect, Exit, Option } from "effect";
import { chatInstallHandoffStore, chatInstallStateStore } from "#connect/chat/installSession";
import { createInvite } from "#connect/invite";
import { readOneTime, takeOneTime } from "#connect/oneTimeStore";
import { seedSlackInvite } from "#connect/slackTestFixtures";
import { beginDiscordInstall, completeDiscordInstall } from "./oauth";
import {
  DISCORD_BOT_USER_ID,
  DiscordConnectTestLayer,
  installDiscordFromInvite,
  seedDiscordGuild,
} from "./testFixtures";

describe("beginDiscordInstall", () => {
  it.effect("stores a single-use state and asks for the Connect bot permissions", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { connectionId, token } = yield* seedSlackInvite;

      const { authorizeUrl } = yield* beginDiscordInstall({ inviteToken: token });

      const url = new URL(authorizeUrl);
      const state = url.searchParams.get("state") ?? "";
      const chosen = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_join_path_chosen",
      );

      expect(url.searchParams.get("redirect_uri")).toMatch(/\/connect\/discord\/oauth\/callback$/);
      expect(url.searchParams.get("scope")).toBe("bot applications.commands identify");
      expect(url.searchParams.get("permissions")).toBe(CONNECT_BOT_PERMISSIONS.toString());
      expect(state).toMatch(/^[\w-]{43}$/);
      expect(
        yield* takeOneTime({ store: chatInstallStateStore("discord"), id: state }),
      ).toStrictEqual(Option.some({ inviteToken: token, connectionId }));
      expect(
        yield* takeOneTime({ store: chatInstallStateStore("discord"), id: state }),
      ).toStrictEqual(Option.none());
      expect(chosen).toMatchObject([
        { properties: { target_connection_id: connectionId, path: "discord" } },
      ]);
      expect(JSON.stringify(chosen)).not.toContain(token);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("keeps Discord off when nobody from the host created the connection or invite", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { connectionId } = yield* seedSlackInvite;

      yield* db.teamConnection.update({
        where: { id: connectionId },
        data: { createdByMemberId: null },
      });

      const { token } = yield* createInvite({ connectionId, memberId: null });
      const exit = yield* Effect.exit(beginDiscordInstall({ inviteToken: token }));

      expect(exit).toStrictEqual(Exit.fail(new ConnectDisabledError()));
      expect(
        Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "connect_join_path_chosen",
        ),
      ).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );
});

describe("completeDiscordInstall", () => {
  it.effect("exchanges the code, records the server and hands off to the channel picker", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { ada, guild } = yield* seedDiscordGuild;
      const { token } = yield* seedSlackInvite;

      const { redirectUrl, nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
      });

      const installation = yield* db.connectChatInstallation.findFirstOrThrow({
        where: { organizationId: REINTERSECT_ORG_ID, provider: "discord" },
      });

      expect(redirectUrl).toBe(
        new URL(
          `${connectJoinPath(token)}/discord?install=${encodeURIComponent(nonce)}`,
          appUrl,
        ).toString(),
      );
      expect(
        yield* readOneTime({ store: chatInstallHandoffStore("discord"), id: nonce }),
      ).toStrictEqual(
        Option.some({
          installationId: installation.id,
          inviteToken: token,
          installerUserId: ada.id,
        }),
      );
      expect(installation).toMatchObject({
        externalWorkspaceId: guild.id,
        externalWorkspaceName: "Acme",
        externalWorkspaceIconUrl: null,
        appId: DISCORD_BOT_USER_ID,
        botId: null,
        botUserId: DISCORD_BOT_USER_ID,
        scopes: [],
        status: "pendingChannel",
        installedByExternalUserId: ada.id,
      });
      expect(Array.map(yield* emulator.members(guild.id), ({ userId }) => userId)).toContain(
        DISCORD_BOT_USER_ID,
      );
      expect(yield* emulator.tokens).toMatchObject([{ userId: ada.id, revoked: true }]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("reuses and reactivates the installation for the same server", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada, guild } = yield* seedDiscordGuild;
      const first = yield* seedSlackInvite;
      const second = yield* seedSlackInvite;

      yield* installDiscordFromInvite({
        inviteToken: first.token,
        installerId: ada.id,
        guildId: guild.id,
      });

      const { id: installationId } = yield* db.connectChatInstallation.findFirstOrThrow({
        where: { provider: "discord", externalWorkspaceId: guild.id },
      });

      yield* revokeChatInstallation({ installationId, reason: "bot_removed" });
      yield* installDiscordFromInvite({
        inviteToken: second.token,
        installerId: ada.id,
        guildId: guild.id,
      });

      expect(
        yield* db.connectChatInstallation.findMany({
          where: { provider: "discord", externalWorkspaceId: guild.id },
        }),
      ).toMatchObject([{ id: installationId, status: "pendingChannel", revokedAt: null }]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("sends a denied install back to the join page without exchanging", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { token } = yield* seedSlackInvite;
      const { authorizeUrl } = yield* beginDiscordInstall({ inviteToken: token });

      const { redirectUrl } = yield* completeDiscordInstall({
        state: Option.fromNullable(new URL(authorizeUrl).searchParams.get("state")),
        code: Option.none(),
        error: Option.some("access_denied"),
      });

      expect(redirectUrl).toBe(`${connectJoinUrl({ shareUrl, token })}?discord=denied`);
      expect(yield* db.connectChatInstallation.count({ where: { provider: "discord" } })).toBe(0);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("sends a code Discord refuses back to the join page as failed", () =>
    Effect.gen(function* () {
      const { token } = yield* seedSlackInvite;
      const { authorizeUrl } = yield* beginDiscordInstall({ inviteToken: token });

      const { redirectUrl } = yield* completeDiscordInstall({
        state: Option.fromNullable(new URL(authorizeUrl).searchParams.get("state")),
        code: Option.some("not-a-real-code"),
        error: Option.none(),
      });

      expect(redirectUrl).toBe(`${connectJoinUrl({ shareUrl, token })}?discord=failed`);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("sends an unknown or replayed state to the expired landing", () =>
    Effect.gen(function* () {
      const { redirectUrl } = yield* completeDiscordInstall({
        state: Option.some("not-a-state"),
        code: Option.some("code-1"),
        error: Option.none(),
      });

      expect(redirectUrl).toBe(new URL("/connect/join?discord=expired", shareUrl).toString());
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );
});
