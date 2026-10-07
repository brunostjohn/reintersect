import type { DiscordConnectInstall } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { ConnectDisabledError } from "@reintersect/effect/errors";
import { CONNECT_JOIN_PATH, connectJoinPath, connectJoinUrl } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  CONNECT_BOT_PERMISSIONS,
  DiscordConnect,
  discordGuildIconUrl,
} from "@reintersect/effect/services";
import { appUrl, backendUrl, shareUrl } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Effect, Option, Schema, String } from "effect";
import { assertNoLiveChatPeer } from "#connect/chat/activation";
import { chatInstallHandoffStore, chatInstallStateStore } from "#connect/chat/installSession";
import { discordPathEnabled, loadUsableInvite } from "#connect/invite";
import { putOneTime, takeOneTime } from "#connect/oneTimeStore";
import { DbError } from "#errors/index";

const DISCORD_CONNECT_REDIRECT_URI = new URL(
  "/connect/discord/oauth/callback",
  backendUrl,
).toString();

const dbFailure = (message: string) => () => new DbError({ message });

class ConnectDiscordInstallRejectedError extends Schema.TaggedError<ConnectDiscordInstallRejectedError>()(
  "ConnectDiscordInstallRejectedError",
  { outcome: Schema.Literal("denied", "failed") },
) {}

const rejected = (outcome: ConnectDiscordInstallRejectedError["outcome"]) =>
  new ConnectDiscordInstallRejectedError({ outcome });

interface DiscordPickerUrlOptions {
  readonly inviteToken: string;
  readonly nonce: string;
}

const discordPickerUrl = ({ inviteToken, nonce }: DiscordPickerUrlOptions) => {
  const url = new URL(`${connectJoinPath(inviteToken)}/discord`, appUrl);

  url.searchParams.set("install", nonce);

  return url.toString();
};

const joinPageWith = (
  inviteToken: string,
  outcome: ConnectDiscordInstallRejectedError["outcome"],
) => {
  const url = new URL(connectJoinUrl({ shareUrl, token: inviteToken }));

  url.searchParams.set("discord", outcome);

  return url.toString();
};

const expiredLanding = () => {
  const url = new URL(CONNECT_JOIN_PATH, shareUrl);

  url.searchParams.set("discord", "expired");

  return url.toString();
};

export interface BeginDiscordInstallOptions {
  readonly inviteToken: string;
}

export const beginDiscordInstall = Effect.fn("connect.discord.beginInstall")(function* ({
  inviteToken,
}: BeginDiscordInstallOptions) {
  const discord = yield* DiscordConnect;
  const analytics = yield* AnalyticsService;

  const { invite, connection, hostPeer } = yield* loadUsableInvite(inviteToken);
  const enabled = yield* discordPathEnabled({ invite, hostPeer });

  if (!enabled) return yield* new ConnectDisabledError();

  yield* assertNoLiveChatPeer(connection.id);

  const state = yield* putOneTime({
    store: chatInstallStateStore("discord"),
    value: { inviteToken, connectionId: connection.id },
  });
  const authorizeUrl = yield* discord.installUrl({
    state,
    redirectUri: DISCORD_CONNECT_REDIRECT_URI,
    permissions: CONNECT_BOT_PERMISSIONS,
  });

  yield* analytics
    .forSubject({
      userId: `connect-join:${hashSecret(inviteToken)}`,
      orgId: hostPeer.organizationId ?? undefined,
    })
    .capture("connect_join_path_chosen", { target_connection_id: connection.id, path: "discord" });

  return { authorizeUrl };
});

interface PersistInstallationOptions {
  readonly organizationId: string;
  readonly install: DiscordConnectInstall;
}

const persistInstallation = Effect.fn("connect.discord.persistInstallation")(function* ({
  organizationId,
  install: { guild, installer },
}: PersistInstallationOptions) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const appId = yield* discord.clientId;
  const bot = yield* discord.currentUser;
  const fields = {
    externalWorkspaceName: Option.getOrElse(
      Option.liftPredicate(guild.name, String.isNonEmpty),
      () => guild.id,
    ),
    externalWorkspaceIconUrl: Option.getOrNull(
      discordGuildIconUrl({ cdnBaseUrl: discord.cdnBaseUrl, guildId: guild.id, icon: guild.icon }),
    ),
    appId,
    botId: null,
    botUserId: bot.id,
    scopes: [],
    installedByExternalUserId: installer.id,
  };

  return yield* db
    .$transaction(
      Effect.gen(function* () {
        const { id } = yield* db.connectChatInstallation.upsert({
          where: {
            organizationId_provider_externalWorkspaceId: {
              organizationId,
              provider: "discord",
              externalWorkspaceId: guild.id,
            },
          },
          create: {
            provider: "discord",
            organizationId,
            externalWorkspaceId: guild.id,
            status: "pendingChannel",
            ...fields,
          },
          update: fields,
          select: { id: true },
        });

        yield* db.connectChatInstallation.updateMany({
          where: { id, status: "revoked" },
          data: { status: "pendingChannel", revokedAt: null },
        });

        return id;
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to store the Discord installation")));
});

interface InstallOptions {
  readonly inviteToken: string;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
}

const install = Effect.fn("connect.discord.install")(function* ({
  inviteToken,
  code,
  error,
}: InstallOptions) {
  const discord = yield* DiscordConnect;

  if (Option.isSome(error)) {
    return yield* rejected(error.value === "access_denied" ? "denied" : "failed");
  }

  const authorizationCode = yield* Option.match(code, {
    onNone: () => Effect.fail(rejected("failed")),
    onSome: Effect.succeed,
  });
  const { hostPeer } = yield* loadUsableInvite(inviteToken);
  const organizationId = yield* Option.fromNullable(hostPeer.organizationId).pipe(
    Effect.catchTag("NoSuchElementException", () => Effect.fail(rejected("failed"))),
  );

  const installed = yield* discord.exchangeInstallCode({
    code: authorizationCode,
    redirectUri: DISCORD_CONNECT_REDIRECT_URI,
  });

  const installationId = yield* persistInstallation({ organizationId, install: installed });

  yield* Effect.annotateCurrentSpan("connect.chat_installation.id", installationId);

  return yield* putOneTime({
    store: chatInstallHandoffStore("discord"),
    value: { installationId, inviteToken, installerUserId: installed.installer.id },
  });
});

export interface CompleteDiscordInstallOptions {
  readonly state: Option.Option<string>;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
}

export const completeDiscordInstall = Effect.fn("connect.discord.completeInstall")(function* ({
  state,
  code,
  error,
}: CompleteDiscordInstallOptions) {
  const session = yield* Effect.transposeMapOption(state, (id) =>
    takeOneTime({ store: chatInstallStateStore("discord"), id }),
  ).pipe(
    Effect.map(Option.flatten),
    Effect.catchTag("RedisError", () => Effect.succeedNone),
  );

  if (Option.isNone(session)) return { redirectUrl: expiredLanding() };

  const { inviteToken, connectionId } = session.value;

  yield* Effect.annotateCurrentSpan("connect.connection.id", connectionId);

  const logFailure = (failure: { readonly _tag: string }) =>
    Effect.logWarning("Failed to complete the Discord install", { causeTag: failure._tag }).pipe(
      Effect.andThen(Effect.fail(rejected("failed"))),
    );

  return yield* install({ inviteToken, code, error }).pipe(
    Effect.catchTags({
      ConnectInviteInvalidError: logFailure,
      DbError: logFailure,
      RedisError: logFailure,
      DiscordRequestError: logFailure,
      DiscordNotConfiguredError: logFailure,
    }),
    Effect.map((nonce) => ({ redirectUrl: discordPickerUrl({ inviteToken, nonce }) })),
    Effect.catchTag("ConnectDiscordInstallRejectedError", ({ outcome }) =>
      Effect.succeed({ redirectUrl: joinPageWith(inviteToken, outcome) }),
    ),
  );
});
