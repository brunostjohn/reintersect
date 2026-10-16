import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  Composio,
  composioWorkspaceUserId,
  RedisClientService,
} from "@reintersect/effect/services";
import { Array, Duration, Effect, Fiber, Match, Option, Schedule, Schema } from "effect";
import { resumeAfterConnection } from "#ai/clientTools/createConnectionResume";
import { createJob } from "#lib/jobs/index";
import { MarketingScheduling } from "#services/marketingScheduling";

const POLL_INTERVAL = Duration.seconds(30);
const WATCH_BUDGET = Duration.minutes(15);
const WATCH_CONCURRENCY = 100;

const TERMINAL_STATUSES = ["FAILED", "EXPIRED", "INACTIVE", "REVOKED"];

interface WatchOptions {
  readonly memberId: string;
  readonly chatId: string;
  readonly messageId: string;
  readonly toolCallId: string;
  readonly connectedAccountId: string;
  readonly toolkitSlug: string;
}

type ConnectionOutcome =
  | { readonly outcome: "connected" }
  | { readonly outcome: "failed"; readonly reason: string };

const resolveAndResume = (
  { memberId, chatId, messageId, toolCallId, toolkitSlug }: WatchOptions,
  outcome: ConnectionOutcome,
) =>
  resumeAfterConnection({
    memberId,
    chatId,
    messageId,
    toolCallId,
    output: { toolkitSlug, ...outcome },
  });

interface CaptureOutcomeOptions {
  readonly memberId: string;
  readonly connectedAccountId: string;
  readonly toolkitSlug: string;
}

const captureOutcome = Effect.fn("jobs.watchConnection.captureOutcome")(
  function* ({
    memberId,
    connectedAccountId,
    toolkitSlug,
    ...result
  }: CaptureOutcomeOptions & ConnectionOutcome) {
    const db = yield* PrismaService;
    const composio = yield* Composio;
    const analytics = yield* AnalyticsService;

    const member = yield* db.member
      .findUnique({ where: { id: memberId }, select: { userId: true, organizationId: true } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(member)) return;

    const { userId, organizationId } = member.value;

    const { items } = yield* composio.connectedAccounts.list({
      userIds: [composioWorkspaceUserId(organizationId)],
      toolkitSlugs: [toolkitSlug],
    });

    const scope = Array.some(items, ({ id }) => id === connectedAccountId) ? "workspace" : "member";

    const session = analytics.forSubject({ memberId, orgId: organizationId, userId });

    yield* Match.value(result).pipe(
      Match.when({ outcome: "connected" }, () =>
        session.capture("connection_created", { toolkit_slug: toolkitSlug, scope }),
      ),
      Match.when({ outcome: "failed" }, () =>
        session.capture("connection_failed", {
          toolkit_slug: toolkitSlug,
          scope,
          reason: "integration-rejected",
        }),
      ),
      Match.exhaustive,
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for a resolved connection watch", { cause }),
  ),
);

const pollOnce = Effect.fn("jobs.watchConnection.poll")(function* (options: WatchOptions) {
  const db = yield* PrismaService;
  const composio = yield* Composio;
  const marketing = yield* MarketingScheduling;

  const account = yield* composio.connectedAccounts.get(options.connectedAccountId);

  if (account.status === "ACTIVE") {
    yield* resolveAndResume(options, { outcome: "connected" });

    yield* captureOutcome({
      memberId: options.memberId,
      connectedAccountId: options.connectedAccountId,
      toolkitSlug: options.toolkitSlug,
      outcome: "connected",
    });

    yield* db.member.findUnique({ where: { id: options.memberId }, select: { userId: true } }).pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.void,
          onSome: ({ userId }) => marketing.scheduleActivation("connectorConnected", userId),
        }),
      ),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Skipping connector milestone after a member lookup failure", {
          cause,
        }),
      ),
    );

    return Option.some(account.status);
  }

  if (TERMINAL_STATUSES.includes(account.status)) {
    const reason = `${options.toolkitSlug} reported the connection as ${account.status.toLowerCase()}.`;

    yield* resolveAndResume(options, { outcome: "failed", reason });

    yield* captureOutcome({
      memberId: options.memberId,
      connectedAccountId: options.connectedAccountId,
      toolkitSlug: options.toolkitSlug,
      outcome: "failed",
      reason,
    });

    return Option.some(account.status);
  }

  return Option.none<string>();
});

export const WatchConnection = createJob({
  id: "watch-connection",
  concurrency: WATCH_CONCURRENCY,
  payload: Schema.Struct({
    memberId: Schema.String,
    chatId: Schema.String,
    messageId: Schema.String,
    toolCallId: Schema.String,
    connectedAccountId: Schema.String,
    toolkitSlug: Schema.String,
    watchId: Schema.String,
  }),
  run: Effect.fn("jobs.watchConnection")(function* ({ watchId, ...options }) {
    const redis = yield* RedisClientService;

    const pollFiber = yield* pollOnce(options).pipe(
      Effect.repeat({
        schedule: Schedule.spaced(POLL_INTERVAL).pipe(
          Schedule.jittered,
          Schedule.upTo(WATCH_BUDGET),
        ),
        until: Option.isSome,
      }),
      Effect.asVoid,
      Effect.fork,
    );

    yield* redis.synchronizedFiberInterrupt(watchId).attachFiber(pollFiber);

    yield* Fiber.join(pollFiber);
  }, Effect.scoped),
});
