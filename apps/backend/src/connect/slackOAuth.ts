import type { SlackBotGrant, SlackTeamInfo } from "@reintersect/effect/services";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { CONNECT_JOIN_PATH, connectJoinPath, connectJoinUrl } from "@reintersect/effect/schema";
import { AgentEnvironmentEncryption, AnalyticsService, Slack } from "@reintersect/effect/services";
import { appUrl, backendUrl, shareUrl } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Clock, Config, Effect, Option, pipe, Schema, String } from "effect";
import { assertNoLiveChatPeer } from "#connect/chat/activation";
import { chatInstallHandoffStore, chatInstallStateStore } from "#connect/chat/installSession";
import { putOneTime, takeOneTime } from "#connect/oneTimeStore";
import { DbError } from "#errors/index";
import { loadUsableInvite } from "./invite";

const slackConnectRedirectUri = Config.string("SLACK_CONNECT_REDIRECT_URI").pipe(
  Config.withDefault(new URL("/connect/slack/oauth/callback", backendUrl).toString()),
  Effect.orDie,
);

const dbFailure = (message: string) => () => new DbError({ message });

class SlackInstallRejected extends Schema.TaggedError<SlackInstallRejected>()(
  "SlackInstallRejected",
  { outcome: Schema.Literal("denied", "failed") },
) {}

const rejected = (outcome: SlackInstallRejected["outcome"]) =>
  new SlackInstallRejected({ outcome });

interface SlackPickerUrlOptions {
  readonly inviteToken: string;
  readonly nonce: string;
}

const slackPickerUrl = ({ inviteToken, nonce }: SlackPickerUrlOptions) => {
  const url = new URL(`${connectJoinPath(inviteToken)}/slack`, appUrl);

  url.searchParams.set("install", nonce);

  return url.toString();
};

const joinPageWith = (inviteToken: string, outcome: SlackInstallRejected["outcome"]) => {
  const url = new URL(connectJoinUrl({ shareUrl, token: inviteToken }));

  url.searchParams.set("slack", outcome);

  return url.toString();
};

const expiredLanding = () => {
  const url = new URL(CONNECT_JOIN_PATH, shareUrl);

  url.searchParams.set("slack", "expired");

  return url.toString();
};

export interface BeginSlackInstallOptions {
  readonly token: string;
}

export const beginSlackInstall = Effect.fn("connect.slack.beginInstall")(function* ({
  token,
}: BeginSlackInstallOptions) {
  const slack = yield* Slack;
  const analytics = yield* AnalyticsService;

  const { connection, hostPeer } = yield* loadUsableInvite(token);

  yield* assertNoLiveChatPeer(connection.id);

  const redirectUri = yield* slackConnectRedirectUri;
  const state = yield* putOneTime({
    store: chatInstallStateStore("slack"),
    value: { inviteToken: token, connectionId: connection.id },
  });
  const authorizeUrl = yield* slack.connectAuthorizeUrl({ state, redirectUri });

  yield* analytics
    .forSubject({
      userId: `connect-join:${hashSecret(token)}`,
      orgId: hostPeer.organizationId ?? undefined,
    })
    .capture("connect_join_path_chosen", { target_connection_id: connection.id, path: "slack" });

  return { authorizeUrl };
});

const loadTeamInfo = Effect.fn("connect.slack.loadTeamInfo")(function* (grant: SlackBotGrant) {
  const slack = yield* Slack;

  const logMissing = (error: { readonly _tag: string }) =>
    Effect.logWarning("Could not load the Slack team info", { causeTag: error._tag }).pipe(
      Effect.as(Option.none<SlackTeamInfo>()),
    );

  return yield* slack.teamInfo(grant.accessToken).pipe(
    Effect.asSome,
    Effect.catchTags({
      SlackApiError: logMissing,
      SlackTokenInvalidError: logMissing,
      SlackRateLimitedError: logMissing,
    }),
  );
});

interface PersistInstallationOptions {
  readonly organizationId: string;
  readonly grant: SlackBotGrant;
  readonly team: Option.Option<SlackTeamInfo>;
}

const persistInstallation = Effect.fn("connect.slack.persistInstallation")(function* ({
  organizationId,
  grant,
  team,
}: PersistInstallationOptions) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const existing = yield* db.connectChatInstallation
    .findUnique({
      where: {
        organizationId_provider_externalWorkspaceId: {
          organizationId,
          provider: "slack",
          externalWorkspaceId: grant.teamId,
        },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack installation")));

  const installationId = pipe(
    Option.fromNullable(existing),
    Option.map(({ id }) => id),
    Option.getOrElse(() => createId()),
  );
  const tokenEnvelope = yield* encryption.encryptSlackConnectBotToken({
    installationId,
    token: grant.accessToken,
  });
  const rotatedAt = new Date(yield* Clock.currentTimeMillis);
  const fields = {
    externalWorkspaceName: pipe(
      Option.liftPredicate(grant.teamName, String.isNonEmpty),
      Option.orElse(() => Option.map(team, ({ name }) => name)),
      Option.getOrElse(() => grant.teamId),
    ),
    externalWorkspaceDomain: pipe(
      team,
      Option.map(({ domain }) => domain),
      Option.getOrNull,
    ),
    externalWorkspaceIconUrl: pipe(
      team,
      Option.flatMap(({ iconUrl }) => iconUrl),
      Option.getOrNull,
    ),
    slackEnterpriseId: Option.getOrNull(grant.enterpriseId),
    appId: grant.appId,
    botId: grant.botUserId,
    botUserId: grant.botUserId,
    scopes: [...grant.scopes],
    installedByExternalUserId: grant.installedBySlackUserId,
  };

  yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* db.connectChatInstallation.upsert({
          where: { id: installationId },
          create: {
            id: installationId,
            provider: "slack",
            organizationId,
            externalWorkspaceId: grant.teamId,
            status: "pendingChannel",
            ...fields,
          },
          update: fields,
        });
        yield* db.connectChatInstallation.updateMany({
          where: { id: installationId, status: "revoked" },
          data: { status: "pendingChannel", revokedAt: null },
        });
        yield* db.connectChatInstallationSecret.upsert({
          where: { installationId },
          create: { installationId, tokenEnvelope, rotatedAt },
          update: { tokenEnvelope, rotatedAt },
        });
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to store the Slack installation")));

  return installationId;
});

interface InstallOptions {
  readonly inviteToken: string;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
}

const install = Effect.fn("connect.slack.install")(function* ({
  inviteToken,
  code,
  error,
}: InstallOptions) {
  const slack = yield* Slack;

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
  const redirectUri = yield* slackConnectRedirectUri;

  const grant = yield* slack.connectExchangeCode({ code: authorizationCode, redirectUri });

  const team = yield* loadTeamInfo(grant);
  const installationId = yield* persistInstallation({ organizationId, grant, team });

  yield* Effect.annotateCurrentSpan("connect.slack_installation.id", installationId);

  return yield* putOneTime({
    store: chatInstallHandoffStore("slack"),
    value: { installationId, inviteToken, installerUserId: grant.installedBySlackUserId },
  });
});

export interface CompleteSlackInstallOptions {
  readonly state: Option.Option<string>;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
}

export const completeSlackInstall = Effect.fn("connect.slack.completeInstall")(function* ({
  state,
  code,
  error,
}: CompleteSlackInstallOptions) {
  const session = yield* Effect.transposeMapOption(state, (id) =>
    takeOneTime({ store: chatInstallStateStore("slack"), id }),
  ).pipe(
    Effect.map(Option.flatten),
    Effect.catchTag("RedisError", () => Effect.succeedNone),
  );

  if (Option.isNone(session)) return { redirectUrl: expiredLanding() };

  const { inviteToken, connectionId } = session.value;

  yield* Effect.annotateCurrentSpan("connect.connection.id", connectionId);

  const logFailure = (failure: { readonly _tag: string }) =>
    Effect.logWarning("Failed to complete the Slack install", { causeTag: failure._tag }).pipe(
      Effect.andThen(Effect.fail(rejected("failed"))),
    );

  return yield* install({ inviteToken, code, error }).pipe(
    Effect.catchTags({
      ConnectInviteInvalidError: logFailure,
      DbError: logFailure,
      RedisError: logFailure,
      SlackApiError: logFailure,
      AgentEnvironmentEncryptionError: logFailure,
    }),
    Effect.map((nonce) => ({ redirectUrl: slackPickerUrl({ inviteToken, nonce }) })),
    Effect.catchTag("SlackInstallRejected", ({ outcome }) =>
      Effect.succeed({ redirectUrl: joinPageWith(inviteToken, outcome) }),
    ),
  );
});
