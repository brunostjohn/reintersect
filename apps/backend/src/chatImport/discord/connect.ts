import type { DiscordInstall } from "@reintersect/effect/services";
import type { DiscordInstallState } from "./installSession";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { Discord, discordGuildIconUrl } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Option, Schema } from "effect";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "#chatImport/jobOptions";
import { reactivateChatImport } from "#chatImport/retry";
import { leaveUnusedDiscordServer } from "./bot";
import { DISCORD_INSTALL_REDIRECT_URI } from "./install";
import { putDiscordInstallHandoff } from "./installSession";

const DISCORD_ADMINISTRATOR = 8n;

export class DiscordInstallRejected extends Schema.TaggedError<DiscordInstallRejected>()(
  "DiscordInstallRejected",
  {
    outcome: Schema.Literal("denied", "missing_permissions", "failed"),
    reason: Schema.Literal(
      "access_denied",
      "missing_permissions",
      "workspace_mismatch",
      "provider_unavailable",
      "internal",
    ),
  },
) {}

const rejected = (
  outcome: DiscordInstallRejected["outcome"],
  reason: DiscordInstallRejected["reason"],
) => new DiscordInstallRejected({ outcome, reason });

const internal = () => rejected("failed", "internal");

const mismatch = () => rejected("failed", "workspace_mismatch");

const missingPermissions = () => rejected("missing_permissions", "missing_permissions");

const grantsAdministrator = (permissions: Option.Option<string>) =>
  permissions.pipe(
    Option.flatMap((raw) => Option.liftThrowable(() => BigInt(raw))()),
    Option.exists(
      // biome-ignore lint/suspicious/noBitwiseOperators: Discord grants permissions as a bitfield
      (bits) => (bits & DISCORD_ADMINISTRATOR) === DISCORD_ADMINISTRATOR,
    ),
  );

interface RecordInstallOptions {
  readonly state: DiscordInstallState;
  readonly install: DiscordInstall;
}

const serverFields = Effect.fn("chatImport.discord.serverFields")(function* ({
  guild,
  installerUserId,
}: DiscordInstall) {
  const discord = yield* Discord;

  return {
    source: "oauth" as const,
    sourceWorkspaceId: guild.id,
    sourceWorkspaceName: guild.name,
    sourceWorkspaceIconUrl: Option.getOrNull(
      discordGuildIconUrl({ cdnBaseUrl: discord.cdnBaseUrl, guildId: guild.id, icon: guild.icon }),
    ),
    private: {
      upsert: {
        create: { sourceUserId: installerUserId },
        update: { sourceUserId: installerUserId },
      },
    },
  };
});

const refuseWithoutAdministrator = Effect.fn("chatImport.discord.refuseWithoutAdministrator")(
  function* ({ state, install }: RecordInstallOptions) {
    const db = yield* PrismaService;

    const current = yield* db.chatImport
      .findFirst({
        where: {
          id: state.importId,
          organizationId: state.orgId,
          provider: "discord",
          OR: [{ status: "active", wizardStep: "connect" }, { status: "failed" }],
        },
        select: { sourceWorkspaceId: true, failedStage: true },
      })
      .pipe(Effect.mapError(internal), Effect.map(Option.fromNullable));

    if (Option.isNone(current)) return yield* missingPermissions();
    if (
      current.value.sourceWorkspaceId !== null &&
      current.value.sourceWorkspaceId !== install.guild.id
    ) {
      return yield* mismatch();
    }

    const now = new Date(yield* Clock.currentTimeMillis);

    yield* db.chatImport
      .update({
        where: { id: state.importId },
        data: {
          ...(yield* serverFields(install)),
          status: "failed",
          failedStage: current.value.failedStage ?? "oauth",
          failureCode: "missingPermissions",
          botLeftAt: now,
        },
      })
      .pipe(Effect.mapError(internal));

    return yield* missingPermissions();
  },
);

const connectImport = Effect.fn("chatImport.discord.connectImport")(function* ({
  state,
  install,
}: RecordInstallOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const { guild } = install;
  const current = yield* db.chatImport
    .findFirst({
      where: {
        id: state.importId,
        organizationId: state.orgId,
        provider: "discord",
        status: "active",
        wizardStep: "connect",
      },
      select: { sourceWorkspaceId: true },
    })
    .pipe(Effect.mapError(internal), Effect.map(Option.fromNullable));

  if (Option.isNone(current)) return yield* internal();
  if (current.value.sourceWorkspaceId !== null && current.value.sourceWorkspaceId !== guild.id) {
    return yield* mismatch();
  }

  const now = new Date(yield* Clock.currentTimeMillis);

  const connected = yield* db.chatImport
    .update({
      where: { id: state.importId, status: "active", wizardStep: "connect", provider: "discord" },
      data: {
        ...(yield* serverFields(install)),
        connectedAt: now,
        snapshotStatus: "queued",
        botLeftAt: null,
      },
    })
    .pipe(
      Effect.asSome,
      Effect.catchTag("PrismaRecordNotFoundError", () => Effect.succeedNone),
      Effect.mapError(internal),
    );

  if (Option.isNone(connected)) return yield* internal();

  yield* schedule("chat-import-discord-snapshot", {
    payload: { importId: state.importId },
    idempotencyKey: `${state.importId}-${now.getTime()}`,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  }).pipe(Effect.mapError(internal));
});

const reconnectImport = Effect.fn("chatImport.discord.reconnectImport")(function* ({
  state,
  install,
}: RecordInstallOptions) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport
    .findFirst({
      where: { id: state.importId, organizationId: state.orgId, provider: "discord" },
    })
    .pipe(Effect.mapError(internal), Effect.map(Option.fromNullable));

  if (Option.isNone(chatImport) || chatImport.value.status !== "failed") return yield* internal();
  if (chatImport.value.sourceWorkspaceId !== install.guild.id) return yield* mismatch();

  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db.chatImport
    .update({
      where: { id: state.importId, status: "failed" },
      data: {
        ...(yield* serverFields(install)),
        connectedAt: chatImport.value.connectedAt ?? now,
        botLeftAt: null,
      },
    })
    .pipe(Effect.mapError(internal));
  yield* reactivateChatImport(chatImport.value).pipe(Effect.mapError(internal));
});

interface RecordCheckedInstallOptions extends RecordInstallOptions {
  readonly administrator: boolean;
}

const recordInstall = Effect.fn("chatImport.discord.recordInstall")(function* ({
  state,
  install,
  administrator,
}: RecordCheckedInstallOptions) {
  const db = yield* PrismaService;

  const elsewhere = yield* db.chatImport
    .count({
      where: {
        provider: "discord",
        source: "oauth",
        sourceWorkspaceId: install.guild.id,
        organizationId: { not: state.orgId },
        botLeftAt: null,
      },
    })
    .pipe(Effect.mapError(internal));

  if (elsewhere > 0) return yield* mismatch();
  if (!administrator) return yield* refuseWithoutAdministrator({ state, install });

  yield* Effect.if(state.reconnect, {
    onTrue: () => reconnectImport({ state, install }),
    onFalse: () => connectImport({ state, install }),
  });

  return yield* putDiscordInstallHandoff({
    importId: state.importId,
    memberId: state.memberId,
    orgId: state.orgId,
  }).pipe(Effect.mapError(internal));
});

export interface ConnectDiscordInstallOptions {
  readonly state: DiscordInstallState;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
  readonly permissions: Option.Option<string>;
}

export const connectDiscordInstall = Effect.fn("chatImport.discord.connectInstall")(function* ({
  state,
  code,
  error,
  permissions,
}: ConnectDiscordInstallOptions) {
  const discord = yield* Discord;

  if (Option.isSome(error)) {
    return yield* error.value === "access_denied"
      ? rejected("denied", "access_denied")
      : rejected("failed", "provider_unavailable");
  }

  if (Option.isNone(code)) return yield* rejected("failed", "provider_unavailable");

  const install = yield* discord
    .exchangeInstallCode({ code: code.value, redirectUri: DISCORD_INSTALL_REDIRECT_URI })
    .pipe(
      Effect.catchTags({
        DiscordRequestError: ({ reason, status }) =>
          Effect.logWarning("Discord rejected the install code exchange", { reason, status }).pipe(
            Effect.andThen(Effect.fail(rejected("failed", "provider_unavailable"))),
          ),
        DiscordNotConfiguredError: () => Effect.fail(internal()),
      }),
    );

  yield* Effect.annotateCurrentSpan("discord.guild_id", install.guild.id);

  return yield* recordInstall({
    state,
    install,
    administrator: grantsAdministrator(permissions),
  }).pipe(
    Effect.tapError(() =>
      leaveUnusedDiscordServer(install.guild.id).pipe(
        logAndIgnoreFailure({
          label: "Failed to leave a Discord server after a rejected install",
          context: { importId: state.importId },
        }),
      ),
    ),
  );
});
