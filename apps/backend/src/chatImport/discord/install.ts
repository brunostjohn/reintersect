import type { ChatImportSource } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { ChatImportStateError, GenericError } from "@reintersect/effect/errors";
import { Discord } from "@reintersect/effect/services";
import { backendUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { needsChatImportReconnect } from "#chatImport/retry";
import { ensureActiveImport, sameOriginReturnTo } from "#chatImport/start";
import { DbError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { loadDiscordImportForAdmin, requireDiscordImportAccess } from "./access";
import { DiscordInstallHandoffInvalidError } from "./errors";
import { putDiscordInstallState, takeDiscordInstallHandoff } from "./installSession";

export const DISCORD_IMPORT_LANDING_PATH = "/onboarding/discord";

export const DISCORD_INSTALL_REDIRECT_URI = new URL(
  "/chat-import/discord/install/callback",
  backendUrl,
).toString();

const unavailable = (message: string) => () => new GenericError({ message });

const installUrlFor = Effect.fn("chatImport.discord.installUrl")(function* (state: string) {
  const discord = yield* Discord;

  return yield* discord
    .installUrl({ state, redirectUri: DISCORD_INSTALL_REDIRECT_URI })
    .pipe(
      Effect.catchTag("DiscordNotConfiguredError", () =>
        Effect.fail(new GenericError({ message: "Discord is not set up right now" })),
      ),
    );
});

export interface BeginDiscordImportOptions {
  readonly source: ChatImportSource;
  readonly returnTo?: string;
}

export const beginDiscordImport = Effect.fn("chatImport.discord.begin")(function* ({
  source,
  returnTo,
}: BeginDiscordImportOptions) {
  const db = yield* PrismaService;

  const paid = yield* requireDiscordImportAccess;
  const chatImport = yield* ensureActiveImport({ paid, provider: "discord", source });

  const atConnect = chatImport.status === "active" && chatImport.wizardStep === "connect";

  if (!atConnect && (source === "oauth" || chatImport.provider !== "discord")) {
    return yield* new ChatImportStateError({ expected: "connect" });
  }

  yield* db.chatImport
    .update({ where: { id: chatImport.id }, data: { provider: "discord", source } })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to update the Discord import" })),
      Effect.when(
        () => atConnect && (chatImport.source !== source || chatImport.provider !== "discord"),
      ),
    );

  if (source === "export") return { importId: chatImport.id, installUrl: Option.none<string>() };

  const state = yield* putDiscordInstallState({
    importId: chatImport.id,
    memberId: paid.member.id,
    orgId: paid.org.id,
    userId: paid.user.id,
    returnTo: Option.getOrNull(sameOriginReturnTo(returnTo)),
    reconnect: false,
  }).pipe(Effect.mapError(unavailable("Discord is unavailable right now")));
  const installUrl = yield* installUrlFor(state);

  return { importId: chatImport.id, installUrl: Option.some(installUrl) };
});

export interface ReconnectDiscordImportOptions {
  readonly importId: string;
  readonly returnTo?: string;
}

export const reconnectDiscordImport = Effect.fn("chatImport.discord.reconnect")(function* ({
  importId,
  returnTo,
}: ReconnectDiscordImportOptions) {
  const { paid, chatImport } = yield* loadDiscordImportForAdmin(importId);

  const reconnectable =
    chatImport.status === "failed" &&
    chatImport.source === "oauth" &&
    needsChatImportReconnect(chatImport);

  if (!reconnectable) return yield* new ChatImportStateError({ expected: "reconnect" });

  const guildId = yield* Option.match(Option.fromNullable(chatImport.sourceWorkspaceId), {
    onNone: () => Effect.fail(new ChatImportStateError({ expected: "connected" })),
    onSome: Effect.succeed,
  });

  const state = yield* putDiscordInstallState({
    importId,
    memberId: paid.member.id,
    orgId: paid.org.id,
    userId: paid.user.id,
    returnTo: Option.getOrNull(sameOriginReturnTo(returnTo)),
    reconnect: true,
  }).pipe(Effect.mapError(unavailable("Discord is unavailable right now")));

  const installUrl = new URL(yield* installUrlFor(state));
  const query = new URLSearchParams([
    ...installUrl.searchParams,
    ["guild_id", guildId],
    ["disable_guild_select", "true"],
  ]);

  return { importId, installUrl: `${installUrl.origin}${installUrl.pathname}?${query}` };
});

export const completeDiscordInstall = Effect.fn("chatImport.discord.completeInstall")(function* (
  handoffNonce: string,
) {
  const paid = yield* CurrentPaid;

  const handoff = yield* takeDiscordInstallHandoff(handoffNonce).pipe(
    Effect.mapError(unavailable("Discord is unavailable right now")),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new DiscordInstallHandoffInvalidError()),
        onSome: Effect.succeed,
      }),
    ),
  );

  if (handoff.memberId !== paid.member.id || handoff.orgId !== paid.org.id) {
    return yield* new DiscordInstallHandoffInvalidError();
  }

  const { chatImport } = yield* loadDiscordImportForAdmin(handoff.importId);

  return { importId: chatImport.id };
});
