import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { evictPublicRecap, evictPublicRsvps } from "@reintersect/effect/calls";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { CallScheduling } from "#calls/scheduling";

const PUBLIC_RECAP_REVALIDATION_BATCH = 20;

const PUBLIC_RECAP_EVICTION_CONCURRENCY = 8;

const PUBLICLY_READABLE_CALL = {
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

export const invalidateWorkspacePublicPages = Effect.fn("calls.publicPages.invalidateWorkspace")(
  function* (organizationId: string) {
    const db = yield* PrismaService;

    const calls = yield* db.call.findMany({
      where: { organizationId, ...CALL_WITH_PUBLIC_PAGE },
      select: { id: true },
    });

    yield* invalidatePublicRecaps({ callIds: Array.map(calls, ({ id }) => id) });
  },
  logAndIgnoreFailure({ label: "Invalidating a workspace's public pages failed" }),
);

export const invalidateUserPublicPages = Effect.fn("calls.publicPages.invalidateUser")(
  function* (userId: string) {
    const db = yield* PrismaService;

    const participations = yield* db.callParticipant.findMany({
      where: { member: { userId }, call: { status: "ended", ...PUBLICLY_READABLE_CALL } },
      select: { callId: true },
      distinct: ["callId"],
    });
    const invitations = yield* db.callInvite.findMany({
      where: { invitedBy: { userId }, tokenHash: { not: null } },
      select: { callId: true },
      distinct: ["callId"],
    });

    yield* invalidatePublicRecaps({
      callIds: Array.dedupe(Array.map([...participations, ...invitations], ({ callId }) => callId)),
    });
  },
  logAndIgnoreFailure({ label: "Invalidating a user's public pages failed" }),
);
