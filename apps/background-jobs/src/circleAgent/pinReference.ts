import type { WebReferenceTarget } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { classifyReferenceUrl, parseWebReferenceUrl } from "@reintersect/effect/schema";
import { ConnectorResources } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Option, pipe } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";

const APP_ORIGINS: ReadonlyArray<string> = [appUrl];

export const PIN_REFERENCE_TIMEOUT = Duration.seconds(5);

interface PinnedBookmarkMember {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

interface BindPinnedBookmarkOptions {
  readonly bookmarkId: string;
  readonly href: string;
  readonly member: PinnedBookmarkMember;
}

const isSavedPage = (href: string) => {
  const { _tag } = classifyReferenceUrl(href, { extraOrigins: APP_ORIGINS });

  return _tag === "web" || _tag === "provider";
};

const pinnedWebTarget = (href: string) =>
  pipe(
    Option.liftPredicate(href, isSavedPage),
    Option.flatMap((value) => Option.fromNullable(parseWebReferenceUrl(value))),
  );

interface BindTargetOptions extends BindPinnedBookmarkOptions {
  readonly target: WebReferenceTarget;
}

const bindTarget = Effect.fn("circleAgent.pin.bindTarget")(function* ({
  bookmarkId,
  member,
  target,
}: BindTargetOptions) {
  const db = yield* PrismaService;
  const resources = yield* ConnectorResources;
  const searchSync = yield* SearchSyncScheduler;

  const now = new Date(yield* Clock.currentTimeMillis);
  const resolved = yield* resources.resolveExternalReference({
    orgId: member.orgId,
    requestedBy: member,
    session: member,
    target,
    trigger: "bookmark",
  });
  const { externalRef } = yield* resources.writeConnectorResourceSnapshot({
    details: resolved.details,
    now,
    organizationId: member.orgId,
    target: resolved.target,
  });

  yield* db.referenceOccurrence.upsert({
    where: {
      sourceKind_sourceId_externalRef: {
        sourceKind: "bookmark",
        sourceId: bookmarkId,
        externalRef,
      },
    },
    create: {
      organizationId: member.orgId,
      provider: "Web",
      externalRef,
      sourceKind: "bookmark",
      sourceId: bookmarkId,
      teamBookmarkId: bookmarkId,
      authorMemberId: member.memberId,
      form: "bookmark",
      position: 0,
    },
    update: { teamBookmarkId: bookmarkId, authorMemberId: member.memberId },
  });
  yield* searchSync.scheduleLinkSync({ externalRef, organizationId: member.orgId });
});

export const bindPinnedBookmark = (options: BindPinnedBookmarkOptions) =>
  Option.match(pinnedWebTarget(options.href), {
    onNone: () => Effect.void,
    onSome: (target) =>
      bindTarget({ ...options, target }).pipe(
        Effect.timeout(PIN_REFERENCE_TIMEOUT),
        Effect.catchAll((cause) =>
          Effect.logWarning("Could not bind a pinned bookmark to its web record", {
            cause,
            bookmarkId: options.bookmarkId,
          }),
        ),
      ),
  });
