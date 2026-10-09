import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { evictPublicRecap, evictPublicRsvps } from "@reintersect/effect/calls";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { CallScheduling } from "#calls/scheduling";

const PUBLIC_RECAP_REVALIDATION_BATCH = 20;

const PUBLIC_RECAP_EVICTION_CONCURRENCY = 8;

export const PUBLICLY_READABLE_CALL = {
  OR: [
    { recapShareToken: { not: null } },
    { invites: { some: { recapTokenHash: { not: null } } } },
  ],
} satisfies Prisma.CallWhereInput;

export const CALL_WITH_PUBLIC_PAGE = {
  OR: [
    { status: "ended", ...PUBLICLY_READABLE_CALL },
    { invites: { some: { tokenHash: { not: null } } } },
  ],
} satisfies Prisma.CallWhereInput;

const evictPublicPages = (callId: string) =>
  Effect.all([evictPublicRecap(callId), evictPublicRsvps(callId)], { discard: true });

export interface InvalidatePublicRecapsOptions {
  readonly callIds: ReadonlyArray<string>;
  readonly delayMs?: number;
}

export const invalidatePublicRecaps = Effect.fn("calls.publicRecap.invalidate")(function* ({
  callIds,
  delayMs = 0,
}: InvalidatePublicRecapsOptions) {
  const scheduling = yield* CallScheduling;

  if (!Array.isNonEmptyReadonlyArray(callIds)) return;

  yield* Effect.forEach(callIds, evictPublicPages, {
    concurrency: PUBLIC_RECAP_EVICTION_CONCURRENCY,
    discard: true,
  }).pipe(
    logAndIgnoreFailure({ label: "Evicting cached public recaps failed", context: { callIds } }),
  );
  yield* Effect.forEach(
    Array.chunksOf(callIds, PUBLIC_RECAP_REVALIDATION_BATCH),
    (batch) =>
      scheduling.schedulePublicRecapRevalidation({ callIds: batch, delayMs }).pipe(
        logAndIgnoreFailure({
          label: "Scheduling public recap revalidation failed",
          context: { callIds: batch },
        }),
      ),
    { discard: true },
  );
});

export const invalidateSharedPublicRecap = Effect.fn("calls.publicRecap.invalidateShared")(
  function* (callId: string) {
    const db = yield* PrismaService;

    const shared = yield* db.call.count({ where: { id: callId, ...PUBLICLY_READABLE_CALL } });

    yield* invalidatePublicRecaps({ callIds: [callId] }).pipe(Effect.when(() => shared > 0));
  },
  logAndIgnoreFailure({ label: "Invalidating a shared public recap failed" }),
);

export const invalidateCallPublicPages = Effect.fn("calls.publicPages.invalidateCall")(
  function* (callId: string) {
    const db = yield* PrismaService;

    const exposed = yield* db.call.count({ where: { id: callId, ...CALL_WITH_PUBLIC_PAGE } });

    yield* invalidatePublicRecaps({ callIds: [callId] }).pipe(Effect.when(() => exposed > 0));
  },
  logAndIgnoreFailure({ label: "Invalidating a call's public pages failed" }),
);
