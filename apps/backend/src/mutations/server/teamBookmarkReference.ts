import type { DefaultContext } from "@reintersect/database/zero";
import type { TeamBookmarkKind, WebReferenceTarget } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { classifyReferenceUrl, parseWebReferenceUrl, webRef } from "@reintersect/effect/schema";
import { ConnectorResources } from "@reintersect/effect/services";
import { appUrl, defer, shareUrl } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { scheduleLinkSync } from "#meilisearchSync";

const APP_ORIGINS: ReadonlyArray<string> = [appUrl];

const SHARE_ORIGINS: ReadonlyArray<string> = [shareUrl];

export interface BookmarkReferenceSource {
  readonly id: string;
  readonly teamId: string;
  readonly kind: TeamBookmarkKind;
  readonly href: string | null;
  readonly addedByMemberId: string | null;
}

interface BookmarkReferenceOptions {
  readonly ctx: DefaultContext;
  readonly bookmark: BookmarkReferenceSource;
}

interface PersistWebRecordOptions {
  readonly ctx: DefaultContext;
  readonly target: WebReferenceTarget;
}

interface ReplaceBookmarkOccurrenceOptions extends BookmarkReferenceOptions {
  readonly externalRef: Option.Option<string>;
}

interface SyncBookmarkReferenceOptions extends BookmarkReferenceOptions {
  readonly target: Option.Option<WebReferenceTarget>;
}

interface ScheduleLinkSyncsOptions {
  readonly organizationId: string;
  readonly externalRefs: ReadonlyArray<string>;
}

const isSavedPage = (href: string) => {
  const { _tag } = classifyReferenceUrl(href, {
    extraOrigins: APP_ORIGINS,
    shareOrigins: SHARE_ORIGINS,
  });

  return _tag === "web" || _tag === "provider";
};

const webTargetOf = ({ href, kind }: BookmarkReferenceSource) =>
  pipe(
    Option.fromNullable(href),
    Option.filter((value) => kind === "link" && isSavedPage(value)),
    Option.flatMap((value) => Option.fromNullable(parseWebReferenceUrl(value))),
  );

const persistWebRecord = Effect.fn("teamBookmarkReference.persistWebRecord")(function* ({
  ctx,
  target,
}: PersistWebRecordOptions) {
  const resources = yield* ConnectorResources;

  const session = { memberId: ctx.memberId, orgId: ctx.orgId, userId: ctx.userId };
  const resolved = yield* resources.resolveExternalReference({
    orgId: ctx.orgId,
    requestedBy: session,
    session,
    target,
    trigger: "bookmark",
  });
  const now = new Date(yield* Clock.currentTimeMillis);
  const written = yield* resources.writeConnectorResourceSnapshot({
    details: resolved.details,
    now,
    organizationId: ctx.orgId,
    target: resolved.target,
  });

  return written.externalRef;
});

const replaceBookmarkOccurrence = Effect.fn("teamBookmarkReference.replaceOccurrence")(function* ({
  ctx,
  bookmark,
  externalRef,
}: ReplaceBookmarkOccurrenceOptions) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* Effect.transposeMapOption(externalRef, (ref) =>
        db.referenceOccurrence.upsert({
          where: {
            sourceKind_sourceId_externalRef: {
              sourceKind: "bookmark",
              sourceId: bookmark.id,
              externalRef: ref,
            },
          },
          create: {
            organizationId: ctx.orgId,
            provider: "Web",
            externalRef: ref,
            sourceKind: "bookmark",
            sourceId: bookmark.id,
            teamBookmarkId: bookmark.id,
            authorMemberId: bookmark.addedByMemberId,
            form: "bookmark",
            position: 0,
          },
          update: { teamBookmarkId: bookmark.id, authorMemberId: bookmark.addedByMemberId },
        }),
      );

      const stale = yield* db.referenceOccurrence.findMany({
        where: {
          sourceKind: "bookmark",
          sourceId: bookmark.id,
          ...Option.match(externalRef, {
            onNone: () => ({}),
            onSome: (ref) => ({ externalRef: { not: ref } }),
          }),
        },
        select: { id: true, externalRef: true },
      });

      yield* db.referenceOccurrence.deleteMany({
        where: { id: { in: Array.map(stale, ({ id }) => id) } },
      });

      return Array.map(stale, (row) => row.externalRef);
    }),
  );
});

const scheduleLinkSyncs = ({ organizationId, externalRefs }: ScheduleLinkSyncsOptions) =>
  Effect.forEach(
    Array.dedupe(externalRefs),
    (externalRef) => scheduleLinkSync({ externalRef, organizationId }),
    { discard: true },
  );

const syncBookmarkReference = Effect.fn("teamBookmarkReference.sync")(function* ({
  ctx,
  bookmark,
  target,
}: SyncBookmarkReferenceOptions) {
  const externalRef = yield* Effect.transposeMapOption(target, (webTarget) =>
    persistWebRecord({ ctx, target: webTarget }).pipe(
      Effect.tapError((cause) =>
        Effect.logWarning("Could not seed the web record a bookmark names", { cause }),
      ),
      Effect.option,
    ),
  ).pipe(Effect.map(Option.flatten));
  const removed = yield* replaceBookmarkOccurrence({ ctx, bookmark, externalRef });

  yield* scheduleLinkSyncs({
    organizationId: ctx.orgId,
    externalRefs: [...Option.toArray(externalRef), ...removed],
  });
});

export const bindBookmarkReference = ({ ctx, bookmark }: BookmarkReferenceOptions) => {
  const target = webTargetOf(bookmark);
  const annotations = {
    bookmarkId: bookmark.id,
    organizationId: ctx.orgId,
    externalRef: Option.getOrNull(Option.map(target, ({ identifier }) => webRef(identifier))),
  };

  return defer(
    syncBookmarkReference({ ctx, bookmark, target }).pipe(
      Effect.tapError((cause) =>
        Effect.logWarning("Could not bind a bookmark to its web record", { cause }),
      ),
      Effect.ignore,
      Effect.annotateLogs(annotations),
    ),
  );
};

interface UnbindBookmarkReferencesOptions {
  readonly ctx: DefaultContext;
  readonly bookmarkId: string;
}

export const unbindBookmarkReferences = Effect.fn("teamBookmarkReference.unbind")(function* ({
  ctx,
  bookmarkId,
}: UnbindBookmarkReferencesOptions) {
  const tx = yield* TransactionService;

  const subtree = yield* tx.run(
    builder.teamBookmark.where(({ or, cmp }) =>
      or(cmp("id", "=", bookmarkId), cmp("parentId", "=", bookmarkId)),
    ),
  );
  const externalRefs = Array.filterMap(subtree, (bookmark) =>
    Option.map(webTargetOf(bookmark), ({ identifier }) => webRef(identifier)),
  );

  yield* defer(scheduleLinkSyncs({ organizationId: ctx.orgId, externalRefs }));
});
