import type { ChatImportSource } from "@reintersect/database/generatedClient";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  ChatImportStateError,
  ChatImportWorkspaceMismatchError,
  GenericError,
  SlackOAuthHandoffInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { backendUrl } from "@reintersect/effect/utils";
import { Clock, Config, Effect, Option } from "effect";
import { loadImportForAdmin, requireChatImportAccess } from "#chatImport/access";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "#chatImport/jobOptions";
import { ensureActiveImport, sameOriginReturnTo } from "#chatImport/start";
import { DbError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { completeSlackReconnect, reconnectsSlackBot } from "./oauthReconnect";
import { putSlackOAuthState, slackImportTokens, takeSlackOAuthHandoff } from "./oauthSession";

export const SLACK_IMPORT_LANDING_PATH = "/onboarding/slack";

export const slackImportRedirectUri = Config.string("SLACK_IMPORT_REDIRECT_URI").pipe(
  Config.withDefault(new URL("/slack-import/oauth/callback", backendUrl).toString()),
  Effect.orDie,
);

const unavailable = (message: string) => () => new GenericError({ message });

export interface BeginSlackImportOptions {
  readonly source: ChatImportSource;
  readonly returnTo?: string;
}

export const beginSlackImport = Effect.fn("chatImport.slack.begin")(function* ({
  source,
  returnTo,
}: BeginSlackImportOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const paid = yield* requireChatImportAccess;
  const chatImport = yield* ensureActiveImport({ paid, provider: "slack", source });

  const atConnect = chatImport.wizardStep === "connect";
  const reconnect = source === "oauth" && reconnectsSlackBot(chatImport);

  if (!(atConnect || reconnect) && (source === "oauth" || chatImport.provider !== "slack")) {
    return yield* new ChatImportStateError({ expected: "connect" });
  }

  yield* db.chatImport
    .update({ where: { id: chatImport.id }, data: { provider: "slack", source } })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to update the Slack import" })),
      Effect.when(
        () => atConnect && (chatImport.source !== source || chatImport.provider !== "slack"),
      ),
    );

  if (source === "export") return { importId: chatImport.id, authorizeUrl: null };

  const redirectUri = yield* slackImportRedirectUri;

  const state = yield* putSlackOAuthState({
    importId: chatImport.id,
    memberId: paid.member.id,
    orgId: paid.org.id,
    userId: paid.user.id,
    returnTo: Option.getOrNull(sameOriginReturnTo(returnTo)),
    reconnect,
  }).pipe(Effect.mapError(unavailable("Slack sign-in is unavailable right now")));

  return { importId: chatImport.id, authorizeUrl: slack.authorizeUrl({ state, redirectUri }) };
});

export const completeSlackOAuth = Effect.fn("chatImport.slack.completeOAuth")(function* (
  handoffNonce: string,
) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;
  const slack = yield* Slack;
  const encryption = yield* AgentEnvironmentEncryption;
  const paid = yield* CurrentPaid;

  const handoff = yield* takeSlackOAuthHandoff(handoffNonce).pipe(
    Effect.mapError(unavailable("Slack sign-in is unavailable right now")),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new SlackOAuthHandoffInvalidError()),
        onSome: Effect.succeed,
      }),
    ),
  );

  const revokeHandoffToken = encryption
    .decryptChatImportToken({ importId: handoff.importId, envelope: handoff.tokenEnvelope })
    .pipe(Effect.flatMap(slack.revokeToken), Effect.ignore);

  if (handoff.reconnect) {
    return yield* completeSlackReconnect(handoff).pipe(
      Effect.tapErrorTag("ChatImportWorkspaceMismatchError", () => revokeHandoffToken),
    );
  }

  const { importId, connectedAt } = yield* Effect.gen(function* () {
    if (handoff.memberId !== paid.member.id || handoff.orgId !== paid.org.id) {
      return yield* new SlackOAuthHandoffInvalidError();
    }

    const { chatImport } = yield* loadImportForAdmin(handoff.importId);

    if (
      chatImport.status !== "active" ||
      chatImport.wizardStep !== "connect" ||
      chatImport.provider !== "slack"
    ) {
      return yield* new ChatImportStateError({ expected: "connect" });
    }

    if (chatImport.sourceWorkspaceId !== null && chatImport.sourceWorkspaceId !== handoff.team.id) {
      return yield* new ChatImportWorkspaceMismatchError();
    }

    const now = new Date(yield* Clock.currentTimeMillis);
    const tokens = slackImportTokens(handoff);

    const connected = yield* db.chatImport
      .update({
        where: { id: chatImport.id, status: "active", wizardStep: "connect", provider: "slack" },
        data: {
          source: "oauth",
          sourceWorkspaceId: handoff.team.id,
          sourceWorkspaceName: handoff.team.name,
          connectedAt: now,
          snapshotStatus: "queued",
          wizardStep: "circles",
          slackBotConnected: handoff.botTokenEnvelope !== null,
          private: { upsert: { create: tokens, update: tokens } },
        },
      })
      .pipe(
        Effect.asSome,
        Effect.catchTag("PrismaRecordNotFoundError", () => Effect.succeedNone),
        Effect.mapError(() => new DbError({ message: "Failed to connect the Slack import" })),
      );

    if (Option.isNone(connected)) return yield* new ChatImportStateError({ expected: "connect" });

    return { importId: chatImport.id, connectedAt: now };
  }).pipe(Effect.tapError(() => revokeHandoffToken));

  yield* schedule("chat-import-snapshot", {
    payload: { importId },
    idempotencyKey: `${importId}-${connectedAt.getTime()}`,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  }).pipe(Effect.mapError(unavailable("Slack import could not be scheduled")));

  return { importId };
});
