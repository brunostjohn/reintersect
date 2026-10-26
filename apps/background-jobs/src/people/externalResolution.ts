import type { AnalyticsSubject } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Match, Option, pipe } from "effect";
import { settlePersonPromiseNudges } from "#activity/personPromiseNudges";
import { scheduleConversationStatusEvent } from "#circleChat/status/schedule";

export type ExternalResolutionMechanism = "auto" | "relayed";

export interface ExternalResolution {
  readonly target: "wait" | "promise";
  readonly id: string;
  readonly ref: string;
}

export interface ResolveExternalItemsOptions {
  readonly resolutions: ReadonlyArray<ExternalResolution>;
  readonly mechanism: ExternalResolutionMechanism;
  readonly subject: AnalyticsSubject;
}

const RESOLUTION = { auto: "answered", relayed: "relayed" } as const;

export const resolveExternalItems = Effect.fn("people.resolveExternalItems")(function* ({
  resolutions,
  mechanism,
  subject,
}: ResolveExternalItemsOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const resolvedAt = new Date(yield* Clock.currentTimeMillis);
  const resolution = RESOLUTION[mechanism];
  const outcomes = yield* Effect.forEach(
    Array.dedupeWith(resolutions, (a, b) => a.id === b.id),
    ({ target, id, ref }) =>
      Match.value(target).pipe(
        Match.when("wait", () =>
          Effect.gen(function* () {
            const wait = yield* db.conversationExternalWait.findFirst({
              where: { id, resolvedAt: null },
              select: { teamId: true, postId: true },
            });
            const updated = yield* db.conversationExternalWait.updateMany({
              where: { id, resolvedAt: null },
              data: { resolvedAt, resolution, resolutionRef: ref },
            });

            return { target, id, changed: updated.count > 0, wait, promise: null };
          }),
        ),
        Match.when("promise", () =>
          Effect.gen(function* () {
            const promise = yield* db.personPromise.findFirst({
              where: { id, status: "open" },
              select: { id: true, callId: true, postId: true },
            });
            const updated = yield* db.personPromise.updateMany({
              where: { id, status: "open" },
              data: { status: "kept", resolvedAt, resolution, resolutionRef: ref },
            });

            return { target, id, changed: updated.count > 0, wait: null, promise };
          }),
        ),
        Match.exhaustive,
      ),
  );
  const changed = Array.filter(outcomes, ({ changed: done }) => done);

  yield* Effect.forEach(
    changed,
    ({ target, id }) =>
      analytics.forSubject(subject).capture("external_wait_resolved", {
        $insert_id: `external-${target}-${id}`,
        mechanism,
        target,
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    pipe(
      changed,
      Array.filterMap(({ wait }) => Option.fromNullable(wait)),
      Array.dedupeWith((a, b) => a.postId === b.postId),
    ),
    ({ teamId, postId }) =>
      scheduleConversationStatusEvent({
        teamId,
        postId,
        event: { _tag: "ExternalWaits" },
        atMs: resolvedAt.getTime(),
      }).pipe(
        logAndIgnoreFailure({
          label: "Couldn't refresh a conversation after an external wait resolved",
          context: { postId },
        }),
      ),
    { discard: true },
  );
  yield* settlePersonPromiseNudges(
    Array.filterMap(changed, ({ promise }) => Option.fromNullable(promise)),
  );
  yield* Effect.annotateCurrentSpan({
    "people.external_resolutions": resolutions.length,
    "people.external_resolved": changed.length,
  });

  return changed.length;
});
