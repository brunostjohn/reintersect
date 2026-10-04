import type { SlackOAuthState } from "#chatImport/slack/oauthSession";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import {
  AgentEnvironmentEncryption,
  AnalyticsService,
  SLACK_IMPORT_REQUIRED_USER_SCOPES,
  Slack,
} from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { Api } from "#api";
import { SLACK_IMPORT_LANDING_PATH, slackImportRedirectUri } from "#chatImport/slack/oauth";
import { putSlackOAuthHandoff, takeSlackOAuthState } from "#chatImport/slack/oauthSession";
import { sameOriginReturnTo } from "#chatImport/start";

class SlackOAuthCallbackRejected extends Schema.TaggedError<SlackOAuthCallbackRejected>()(
  "SlackOAuthCallbackRejected",
  {
    outcome: Schema.Literal("denied", "enterprise_unsupported", "scope_missing", "failed"),
    reason: Schema.Literal(
      "access_denied",
      "enterprise_unsupported",
      "scope_missing",
      "provider_unavailable",
      "internal",
    ),
  },
) {}

const rejected = (
  outcome: SlackOAuthCallbackRejected["outcome"],
  reason: SlackOAuthCallbackRejected["reason"],
) => new SlackOAuthCallbackRejected({ outcome, reason });

const unavailable = () => rejected("failed", "provider_unavailable");

const internal = () => rejected("failed", "internal");

const redirectTo = (base: string, search: Record<string, string>) => {
  const url = new URL(base);

  for (const [key, value] of Object.entries(search)) url.searchParams.set(key, value);

  return HttpServerResponse.redirect(url.toString(), { status: 302 });
};

const DEFAULT_LANDING = new URL(SLACK_IMPORT_LANDING_PATH, appUrl).toString();

interface ConnectOptions {
  readonly session: SlackOAuthState;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
}

const connect = Effect.fn("chatImport.slack.callback.connect")(function* ({
  session,
  code,
  error,
}: ConnectOptions) {
  const slack = yield* Slack;
  const encryption = yield* AgentEnvironmentEncryption;

  if (Option.isSome(error)) {
    return yield* error.value === "access_denied"
      ? rejected("denied", "access_denied")
      : unavailable();
  }

  if (Option.isNone(code)) return yield* unavailable();

  const redirectUri = yield* slackImportRedirectUri;

  const grant = yield* slack.exchangeCode({ code: code.value, redirectUri }).pipe(
    Effect.catchTag("SlackApiError", (failure) =>
      Effect.logWarning("Slack rejected the OAuth code exchange", {
        causeTag: failure.cause._tag,
      }).pipe(Effect.andThen(Effect.fail(unavailable()))),
    ),
  );

  const missingScope = Array.some(
    SLACK_IMPORT_REQUIRED_USER_SCOPES,
    (scope) => !grant.scopes.includes(scope),
  );

  return yield* Effect.gen(function* () {
    if (grant.isEnterpriseInstall) {
      return yield* rejected("enterprise_unsupported", "enterprise_unsupported");
    }

    if (missingScope) return yield* rejected("scope_missing", "scope_missing");

    yield* Effect.annotateCurrentSpan("slack_import.bot_granted", Option.isSome(grant.bot));

    const tokenEnvelope = yield* encryption
      .encryptChatImportToken({ importId: session.importId, token: grant.accessToken })
      .pipe(Effect.catchTag("AgentEnvironmentEncryptionError", () => Effect.fail(internal())));
    const botTokenEnvelope = yield* Effect.transposeMapOption(grant.bot, ({ accessToken }) =>
      encryption.encryptChatImportBotToken({ importId: session.importId, token: accessToken }),
    ).pipe(
      Effect.map(Option.getOrNull),
      Effect.catchTag("AgentEnvironmentEncryptionError", () => Effect.fail(internal())),
    );

    return yield* putSlackOAuthHandoff({
      importId: session.importId,
      memberId: session.memberId,
      orgId: session.orgId,
      tokenEnvelope,
      botTokenEnvelope,
      sourceUserId: grant.sourceUserId,
      scopes: grant.scopes,
      team: { id: grant.teamId, name: grant.teamName },
      reconnect: session.reconnect,
    }).pipe(Effect.catchTag("RedisError", () => Effect.fail(internal())));
  }).pipe(
    Effect.tapError(() =>
      slack.revokeToken(grant.accessToken).pipe(
        Effect.ignore,
        Effect.unless(() => session.reconnect),
      ),
    ),
  );
});

export const SlackOAuthCallbackApiLive = HttpApiBuilder.group(
  Api,
  "SlackOAuthCallback",
  (handlers) =>
    handlers.handle(
      "slackOAuthCallback",
      Effect.fn("chatImport.slack.oauthCallback")(function* ({ urlParams }) {
        const analytics = yield* AnalyticsService;

        const session = yield* Effect.transposeMapOption(urlParams.state, takeSlackOAuthState).pipe(
          Effect.map(Option.flatten),
          Effect.catchTag("RedisError", () => Effect.succeedNone),
        );

        if (Option.isNone(session)) return redirectTo(DEFAULT_LANDING, { chatImport: "expired" });

        const { importId, memberId, orgId, userId, returnTo } = session.value;
        const landing = Option.getOrElse(sameOriginReturnTo(returnTo), () => DEFAULT_LANDING);

        yield* Effect.annotateCurrentSpan("slack_import.id", importId);

        return yield* connect({
          session: session.value,
          code: urlParams.code,
          error: urlParams.error,
        }).pipe(
          Effect.map((handoff) => redirectTo(landing, { slackHandoff: handoff })),
          Effect.catchTag("SlackOAuthCallbackRejected", ({ outcome, reason }) =>
            analytics
              .forSubject({ memberId, orgId, userId })
              .capture("import_failed", {
                import_id: importId,
                provider: "slack",
                stage: "oauth",
                reason,
              })
              .pipe(Effect.as(redirectTo(landing, { chatImport: outcome }))),
          ),
        );
      }),
    ),
);
