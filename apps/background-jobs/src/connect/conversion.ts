import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import {
  CONNECT_CONVERSION_STATUS_REASONS,
  CONNECT_LIVE_PEER_STATUSES,
  type ConnectPeerStatus,
  isConnectChatProvider,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, DateTime, Duration, Effect, Option, pipe } from "effect";
import { loadConverter } from "#connect/converter";
import { cancelPendingDeliveries } from "#connect/lapse";
import { Notifications } from "#exports/services/notifications";

const CONVERSION_TRANSITION_BATCH = 500;

const REMINDER_WINDOWS = [
  { window: "1d", lead: Duration.days(1) },
  { window: "7d", lead: Duration.days(7) },
] as const;

const TRANSITION_PEER_SELECT = {
  id: true,
  connectionId: true,
  organizationId: true,
  status: true,
  transitionEndsAt: true,
  convertedFromPeer: { select: { status: true, kind: true } },
} as const;

type TransitionPeer = Prisma.TeamConnectionPeerGetPayload<{
  select: typeof TRANSITION_PEER_SELECT;
}>;

const isLive = (status: ConnectPeerStatus) => Array.contains(CONNECT_LIVE_PEER_STATUSES, status);

const isMoot = ({ status, convertedFromPeer }: TransitionPeer) =>
  !isLive(status) || convertedFromPeer === null || !isLive(convertedFromPeer.status);

const hasEnded = ({ transitionEndsAt }: TransitionPeer, now: Date) =>
  transitionEndsAt !== null && transitionEndsAt <= now;

const reminderWindow = ({ transitionEndsAt }: TransitionPeer, now: Date) =>
  pipe(
    Option.fromNullable(transitionEndsAt),
    Option.flatMap((endsAt) =>
      Array.findFirst(
        REMINDER_WINDOWS,
        ({ lead }) => endsAt.getTime() - now.getTime() <= Duration.toMillis(lead),
      ),
    ),
    Option.map(({ window }) => window),
  );

const clearTransition = Effect.fn("connect.conversion.clearTransition")(function* (peerId: string) {
  const db = yield* PrismaService;

  const { count } = yield* db.teamConnectionPeer.updateMany({
    where: { id: peerId, transitionEndsAt: { not: null } },
    data: { transitionEndsAt: null },
  });

  return count > 0;
});

const stayOnChat = Effect.fn("connect.conversion.stayOnChat")(function* (
  peer: TransitionPeer,
  now: Date,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const resolved = yield* db.$transaction(
    Effect.gen(function* () {
      const { count } = yield* db.teamConnectionPeer.updateMany({
        where: {
          id: peer.id,
          transitionEndsAt: { lte: now },
          status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
        },
        data: {
          transitionEndsAt: null,
          status: "disconnected",
          statusReason: CONNECT_CONVERSION_STATUS_REASONS.transitionExpired,
          disconnectedAt: now,
        },
      });

      yield* cancelPendingDeliveries({ peerIds: [peer.id], now }).pipe(
        Effect.when(() => count > 0),
      );

      return count > 0;
    }),
  );

  if (!resolved) return false;

  const converter = yield* loadConverter(peer.organizationId);
  const stayedOn = pipe(
    Option.fromNullable(peer.convertedFromPeer),
    Option.flatMap(({ kind }) => Option.liftPredicate(kind, isConnectChatProvider)),
  );
  const subject = Option.all({ member: converter, provider: stayedOn });

  yield* Effect.transposeMapOption(subject, ({ member, provider }) =>
    analytics
      .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
      .capture("connect_conversion_path_chosen", {
        $insert_id: `connect-conversion-expired-${peer.id}`,
        target_connection_id: peer.connectionId,
        provider,
        choice: "stay",
        by: "deadline",
      }),
  );

  return true;
});

interface RemindOptions {
  readonly peerId: string;
  readonly window: (typeof REMINDER_WINDOWS)[number]["window"];
}

const remind = Effect.fn("connect.conversion.remind")(function* ({
  peerId,
  window,
}: RemindOptions) {
  const notify = yield* Notifications;

  yield* notify("connect-conversion-reminder", {
    payload: { peerId, window },
    idempotencyKey: `${peerId}-${window}`,
  });
});

export const settleConversionTransitions = Effect.gen(function* () {
  const db = yield* PrismaService;

  const now = DateTime.toDateUtc(yield* DateTime.now);
  const peers = yield* db.teamConnectionPeer.findMany({
    where: { transitionEndsAt: { not: null } },
    orderBy: { transitionEndsAt: "asc" },
    take: CONVERSION_TRANSITION_BATCH,
    select: TRANSITION_PEER_SELECT,
  });
  const [open, moot] = Array.partition(peers, isMoot);
  const [waiting, expired] = Array.partition(open, (peer) => hasEnded(peer, now));
  const reminders = Array.filterMap(waiting, (peer) =>
    Option.map(reminderWindow(peer, now), (window) => ({ peerId: peer.id, window })),
  );

  const cleared = yield* Effect.forEach(moot, ({ id }) => clearTransition(id));
  const stayed = yield* Effect.forEach(expired, (peer) => stayOnChat(peer, now));

  yield* Effect.forEach(
    reminders,
    (reminder) =>
      remind(reminder).pipe(
        logAndIgnoreFailure({
          label: "Could not schedule a connect conversion reminder",
          context: reminder,
        }),
      ),
    { discard: true },
  );

  const counts = {
    candidates: peers.length,
    cleared: Array.filter(cleared, Boolean).length,
    stayedOnChat: Array.filter(stayed, Boolean).length,
    reminders: reminders.length,
  };

  yield* Effect.annotateCurrentSpan(counts);
  yield* Effect.logInfo("Settled connect conversion transitions", counts);
});
