import type { ActivitySession } from "@reintersect/database";
import type { ExternalReferenceTarget, WebReferenceTarget } from "@reintersect/effect/schema";
import type { WebCrawlTrigger, WebPageRow } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { PrismaService } from "@reintersect/database";
import { WEB_PAGE_RETRY_FAILED_AFTER, webPageFreshness } from "@reintersect/effect/links";
import {
  connectorLinkOfTarget,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
  externalRefOfTarget,
} from "@reintersect/effect/schema";
import {
  ConnectorResources,
  cachedIntegrationReference,
  WebPageCrawlScheduler,
  WebPages,
} from "@reintersect/effect/services";
import { Clock, Duration, Effect, Match, Option } from "effect";
import { persistReferenceSnapshot, recordReferenceAccess } from "#apps/references/persist";

const WEB_RESOLVE_RATE_LIMIT = 120;
const WEB_RESOLVE_RATE_WINDOW = Duration.hours(1);

export const consumeWebResolveBudget = Effect.fn("integrations.consumeWebResolveBudget")(function* (
  memberId: string,
) {
  const rateLimiter = yield* RateLimiter.RateLimiter;

  yield* rateLimiter
    .consume({
      algorithm: "token-bucket",
      key: `external-reference::resolve::web::${memberId}`,
      limit: WEB_RESOLVE_RATE_LIMIT,
      onExceeded: "fail",
      tokens: 1,
      window: WEB_RESOLVE_RATE_WINDOW,
    })
    .pipe(
      Effect.catchTag("RateLimiterError", (error) =>
        Match.value(error).pipe(
          Match.when({ reason: "Exceeded" }, ({ retryAfter }) =>
            Effect.flatMap(
              Clock.currentTimeMillis,
              (now) =>
                new ExternalReferenceRateLimited({
                  message: "Too many link lookups. Try again in a few minutes.",
                  retryAt: now + Duration.toMillis(retryAfter),
                }),
            ),
          ),
          Match.when({ reason: "StoreError" }, (cause) =>
            Effect.logWarning("Could not read the link lookup budget", { cause }).pipe(
              Effect.zipRight(
                new ExternalReferenceUnavailable({
                  message: "Link lookups aren't available right now. Try again in a moment.",
                }),
              ),
            ),
          ),
          Match.exhaustive,
        ),
      ),
    );
});

const cooling = (page: WebPageRow, retryAt: Date | null) => ({
  status: "cooling" as const,
  syncedAt: page.fetchedAt,
  retryAt,
});

const refreshStateOfPage = (page: WebPageRow, now: Date) =>
  Match.value(webPageFreshness(page, now)).pipe(
    Match.when("fresh", () =>
      page.status === "Ready"
        ? { status: "fresh" as const, syncedAt: page.fetchedAt, retryAt: null }
        : cooling(
            page,
            Option.getOrNull(
              Option.map(
                Option.fromNullable(page.fetchedAt),
                (fetchedAt) =>
                  new Date(fetchedAt.getTime() + Duration.toMillis(WEB_PAGE_RETRY_FAILED_AFTER)),
              ),
            ),
          ),
    ),
    Match.whenOr("terminal", "exhausted", () => cooling(page, null)),
    Match.whenOr("stale", "retryable", () => ({ status: "stale" as const })),
    Match.exhaustive,
  );

const readWebPageRefreshState = Effect.fn("integrations.readWebPageRefreshState")(function* (
  normalizedUrl: string,
) {
  const pages = yield* WebPages;

  const page = yield* pages.read(normalizedUrl).pipe(
    Effect.tapError((error) =>
      Effect.logWarning("Could not read the saved web page a refresh names", {
        cause: error._tag,
      }),
    ),
    Effect.mapError(
      () => new ExternalReferenceUnavailable({ message: "Unable to read the saved page" }),
    ),
  );
  const now = new Date(yield* Clock.currentTimeMillis);

  return Option.match(page, {
    onNone: () => ({ status: "missing" as const }),
    onSome: (row) => refreshStateOfPage(row, now),
  });
});

export interface ReferenceRequestOptions {
  readonly session: ActivitySession;
  readonly target: ExternalReferenceTarget;
}

interface ResolveAndPersistOptions extends ReferenceRequestOptions {
  readonly trigger: WebCrawlTrigger;
}

interface MemberReferenceOptions extends ReferenceRequestOptions {
  readonly now: Date;
}

export const cachedMemberReference = ({ session, target, now }: MemberReferenceOptions) =>
  Match.value(target).pipe(
    Match.when({ provider: "integration" }, (integrationTarget) =>
      cachedIntegrationReference({
        organizationId: session.orgId,
        memberId: session.memberId,
        target: integrationTarget,
        now,
      }).pipe(
        Effect.catchTag("PrismaConnectionError", (cause) =>
          Effect.logWarning("Could not read a member's cached access to an app reference", {
            cause,
          }).pipe(Effect.as(Option.none())),
        ),
      ),
    ),
    Match.orElse(() => Effect.succeedNone),
  );

export const resolveAndPersist = Effect.fn("integrations.resolveAndPersist")(function* ({
  session,
  target,
  trigger,
}: ResolveAndPersistOptions) {
  const resources = yield* ConnectorResources;

  const { orgId } = session;
  const cached = yield* cachedMemberReference({
    session,
    target,
    now: new Date(yield* Clock.currentTimeMillis),
  });

  if (Option.isSome(cached)) return cached.value;

  const resolved = yield* resources.resolveExternalReference({
    orgId,
    requestedBy: session,
    session,
    target,
    trigger,
  });
  const now = new Date(yield* Clock.currentTimeMillis);
  const written = yield* persistReferenceSnapshot({
    details: resolved.details,
    now,
    organizationId: orgId,
    target: resolved.target,
  }).pipe(
    Effect.tapError((cause) =>
      Effect.logWarning("Could not persist a resolved external reference", {
        cause,
        organizationId: orgId,
        provider: target.provider,
      }),
    ),
    Effect.option,
  );

  yield* recordReferenceAccess({
    organizationId: orgId,
    memberId: session.memberId,
    details: resolved.details,
    externalRef: Option.match(written, {
      onNone: () => externalRefOfTarget(resolved.target),
      onSome: ({ externalRef }) => externalRef,
    }),
    now,
  });

  return { details: resolved.details, syncedAt: Option.isSome(written) ? now : null };
});

export const readStoredReference = Effect.fn("integrations.readStoredReference")(function* ({
  session,
  target,
}: ReferenceRequestOptions) {
  const db = yield* PrismaService;

  const link = connectorLinkOfTarget({ ...target, url: target.url ?? "" });

  return yield* db.connectorResource
    .findUnique({
      where: {
        organizationId_externalRef: {
          organizationId: session.orgId,
          externalRef: link.externalRef,
        },
      },
      select: { syncedAt: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read the connector record a refresh names", {
          cause,
          externalRef: link.externalRef,
          organizationId: session.orgId,
        }).pipe(Effect.as(Option.none<{ readonly syncedAt: Date | null }>())),
      ),
    );
});

interface RefreshWebReferenceOptions {
  readonly session: ActivitySession;
  readonly target: WebReferenceTarget;
}

export const refreshWebReference = Effect.fn("integrations.refreshWebReference")(function* ({
  session,
  target,
}: RefreshWebReferenceOptions) {
  const scheduler = yield* WebPageCrawlScheduler;

  const page = yield* readWebPageRefreshState(target.identifier);

  if (page.status === "fresh" || page.status === "cooling") return page;

  yield* consumeWebResolveBudget(session.memberId);

  const stored = yield* readStoredReference({ session, target });

  if (page.status === "missing" || Option.isNone(stored)) {
    const resolved = yield* resolveAndPersist({ session, target, trigger: "viewer" });

    return { status: "resolved" as const, syncedAt: resolved.syncedAt, retryAt: null };
  }

  yield* scheduler.scheduleCrawl({
    normalizedUrl: target.identifier,
    requestedBy: session,
    trigger: "viewer",
  });

  return { status: "scheduled" as const, syncedAt: stored.value.syncedAt, retryAt: null };
});
