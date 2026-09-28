import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  GenericError,
  SlackImportStateError,
  SlackImportWorkspaceMismatchError,
  SlackOAuthHandoffInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, AnalyticsService, Slack } from "@reintersect/effect/services";
import { appUrl, backendUrl } from "@reintersect/effect/utils";
import { Clock, Config, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { CurrentPaid, type Paid } from "#middleware/paid/definition";
import { loadImportForAdmin, requireSlackImportAccess } from "./access";
import { SLACK_IMPORT_JOB_ATTEMPTS, SLACK_IMPORT_JOB_BACKOFF } from "./jobOptions";
import { putSlackOAuthState, takeSlackOAuthHandoff } from "./oauthSession";

export const SLACK_IMPORT_LANDING_PATH = "/onboarding/slack";

export const slackImportRedirectUri = Config.string("SLACK_IMPORT_REDIRECT_URI").pipe(
  Config.withDefault(new URL("/slack-import/oauth/callback", backendUrl).toString()),
  Effect.orDie,
);

export const sameOriginReturnTo = (returnTo: string | null | undefined) =>
  Option.fromNullable(returnTo).pipe(
    Option.flatMap((candidate) => Option.liftThrowable(() => new URL(candidate, appUrl))()),
    Option.filter((resolved) => resolved.origin === new URL(appUrl).origin),
    Option.map((resolved) => resolved.toString()),
  );

const unavailable = (message: string) => () => new GenericError({ message });

type SlackImportSource = "oauth" | "export";

interface EnsureActiveImportOptions {
  readonly paid: Paid;
  readonly source: SlackImportSource;
}

const ensureActiveImport = Effect.fn("slackImport.ensureActive")(function* ({
  paid,
  source,
}: EnsureActiveImportOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const findActive = db.slackImport
    .findUnique({ where: { activeOrganizationId: paid.org.id } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to load the Slack import" })),
    );

  const existing = yield* findActive;

  if (Option.isSome(existing)) return existing.value;

  const created = yield* db.slackImport
    .create({
      data: {
        organizationId: paid.org.id,
        activeOrganizationId: paid.org.id,
        createdByMemberId: paid.member.id,
        source,
        wizardStep: "connect",
        snapshotStatus: "idle",
      },
    })
    .pipe(
      Effect.asSome,
      Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeedNone),
      Effect.mapError(() => new DbError({ message: "Failed to start the Slack import" })),
    );

  if (Option.isNone(created)) {
    return yield* findActive.pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(new DbError({ message: "Failed to start the Slack import" })),
          onSome: Effect.succeed,
        }),
      ),
    );
  }

  yield* analytics
    .sessionFromAuth(paid)
    .capture("slack_import_started", { import_id: created.value.id, source });

  return created.value;
});

export interface BeginSlackImportOptions {
  readonly source: SlackImportSource;
  readonly returnTo?: string;
}

export const beginSlackImport = Effect.fn("slackImport.begin")(function* ({
  source,
  returnTo,
}: BeginSlackImportOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const paid = yield* requireSlackImportAccess;
  const slackImport = yield* ensureActiveImport({ paid, source });

  const atConnect = slackImport.wizardStep === "connect";

  if (source === "oauth" && !atConnect) {
    return yield* new SlackImportStateError({ expected: "connect" });
  }

  yield* db.slackImport.update({ where: { id: slackImport.id }, data: { source } }).pipe(
    Effect.mapError(() => new DbError({ message: "Failed to update the Slack import" })),
    Effect.when(() => atConnect && slackImport.source !== source),
  );

  if (source === "export") return { importId: slackImport.id, authorizeUrl: null };

  const redirectUri = yield* slackImportRedirectUri;

  const state = yield* putSlackOAuthState({
    importId: slackImport.id,
    memberId: paid.member.id,
    orgId: paid.org.id,
    userId: paid.user.id,
    returnTo: Option.getOrNull(sameOriginReturnTo(returnTo)),
  }).pipe(Effect.mapError(unavailable("Slack sign-in is unavailable right now")));

  return { importId: slackImport.id, authorizeUrl: slack.authorizeUrl({ state, redirectUri }) };
});

export const completeSlackOAuth = Effect.fn("slackImport.completeOAuth")(function* (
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
    .decryptSlackImportToken({ importId: handoff.importId, envelope: handoff.tokenEnvelope })
    .pipe(Effect.flatMap(slack.revokeToken), Effect.ignore);

  const { importId, connectedAt } = yield* Effect.gen(function* () {
    if (handoff.memberId !== paid.member.id || handoff.orgId !== paid.org.id) {
      return yield* new SlackOAuthHandoffInvalidError();
    }

    const { slackImport } = yield* loadImportForAdmin(handoff.importId);

    if (slackImport.status !== "active" || slackImport.wizardStep !== "connect") {
      return yield* new SlackImportStateError({ expected: "connect" });
    }

    if (slackImport.slackTeamId !== null && slackImport.slackTeamId !== handoff.team.id) {
      return yield* new SlackImportWorkspaceMismatchError();
    }

    const now = new Date(yield* Clock.currentTimeMillis);
    const tokenScopes = handoff.scopes.join(",");

    const connected = yield* db.slackImport
      .update({
        where: { id: slackImport.id, status: "active", wizardStep: "connect" },
        data: {
          source: "oauth",
          slackTeamId: handoff.team.id,
          slackTeamName: handoff.team.name,
          connectedAt: now,
          snapshotStatus: "queued",
          wizardStep: "circles",
          private: {
            upsert: {
              create: {
                tokenEnvelope: handoff.tokenEnvelope,
                slackUserId: handoff.slackUserId,
                tokenScopes,
              },
              update: {
                tokenEnvelope: handoff.tokenEnvelope,
                slackUserId: handoff.slackUserId,
                tokenScopes,
              },
            },
          },
        },
      })
      .pipe(
        Effect.asSome,
        Effect.catchTag("PrismaRecordNotFoundError", () => Effect.succeedNone),
        Effect.mapError(() => new DbError({ message: "Failed to connect the Slack import" })),
      );

    if (Option.isNone(connected)) return yield* new SlackImportStateError({ expected: "connect" });

    return { importId: slackImport.id, connectedAt: now };
  }).pipe(Effect.tapError(() => revokeHandoffToken));

  yield* schedule("slack-import-snapshot", {
    payload: { importId },
    idempotencyKey: `${importId}-${connectedAt.getTime()}`,
    attempts: SLACK_IMPORT_JOB_ATTEMPTS,
    backoff: SLACK_IMPORT_JOB_BACKOFF,
  }).pipe(Effect.mapError(unavailable("Slack import could not be scheduled")));

  return { importId };
});
