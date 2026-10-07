import type { ConnectConversionChoice } from "@reintersect/effect/schema";
import type { Paid } from "#middleware/paid/definition";
import {
  retireOriginCallCards,
  scheduleChatConversionNotice,
} from "@reintersect/background-jobs/services";
import { activeSessionMemberWhere, PrismaService } from "@reintersect/database";
import { ConnectConversionClosedError, ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import {
  CONNECT_CONVERSION_STATUS_REASONS,
  CONNECT_LIVE_PEER_STATUSES,
  type ConnectPeerStatus,
  isConnectChatProvider,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { cancelPendingDeliveries } from "./deliveries";

const WORKSPACE_ADMIN_ROLES = ["owner", "admin"];

const CHOICE_STATUS_REASONS = {
  reintersect: CONNECT_CONVERSION_STATUS_REASONS.converted,
  stay: CONNECT_CONVERSION_STATUS_REASONS.stayedOnChat,
} as const satisfies Record<ConnectConversionChoice, string>;

const dbFailure = (message: string) => () => new DbError({ message });

const isLive = (status: ConnectPeerStatus) => Array.contains(CONNECT_LIVE_PEER_STATUSES, status);

const loadConvertedPeer = Effect.fn("connect.conversion.loadPeer")(function* (peerId: string) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer
    .findUnique({
      where: { id: peerId },
      select: {
        id: true,
        connectionId: true,
        kind: true,
        status: true,
        teamId: true,
        organizationId: true,
        transitionEndsAt: true,
        convertedFromPeer: { select: { id: true, kind: true, status: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the connection peer")));

  return yield* Option.fromNullable(peer).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectPeerNotFoundError()),
  );
});

interface AssertWorkspaceAdminOptions {
  readonly paid: Paid;
  readonly organizationId: string | null;
}

const assertWorkspaceAdmin = Effect.fn("connect.conversion.assertWorkspaceAdmin")(function* ({
  paid,
  organizationId,
}: AssertWorkspaceAdminOptions) {
  const db = yield* PrismaService;

  if (organizationId !== paid.org.id) {
    return yield* new UnauthorizedError({
      message: "Only the converted workspace can choose where the conversation continues",
    });
  }

  const admin = yield* db.member
    .findFirst({
      where: {
        ...activeSessionMemberWhere({
          memberId: paid.member.id,
          orgId: paid.org.id,
          userId: paid.user.id,
        }),
        role: { in: WORKSPACE_ADMIN_ROLES },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to check workspace access")));

  if (admin === null) {
    return yield* new UnauthorizedError({
      message: "Only workspace owners and admins can choose where the conversation continues",
    });
  }
});

interface ResolveChoiceOptions {
  readonly peerId: string;
  readonly chatPeerId: string;
  readonly choice: ConnectConversionChoice;
  readonly now: Date;
}

const resolveChoice = Effect.fn("connect.conversion.resolveChoice")(function* ({
  peerId,
  chatPeerId,
  choice,
  now,
}: ResolveChoiceOptions) {
  const db = yield* PrismaService;

  const endedPeerId = choice === "reintersect" ? chatPeerId : peerId;

  return yield* db
    .$transaction(
      Effect.gen(function* () {
        const claimed = yield* db.teamConnectionPeer.updateMany({
          where: {
            id: peerId,
            transitionEndsAt: { gt: now },
            status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
          },
          data: { transitionEndsAt: null },
        });

        if (claimed.count === 0) return Option.none<boolean>();

        const ended = yield* db.teamConnectionPeer.updateMany({
          where: { id: endedPeerId, status: { in: [...CONNECT_LIVE_PEER_STATUSES] } },
          data: {
            status: "disconnected",
            statusReason: CHOICE_STATUS_REASONS[choice],
            disconnectedAt: now,
          },
        });

        yield* cancelPendingDeliveries({ peerId: endedPeerId, now }).pipe(
          Effect.when(() => ended.count > 0),
        );

        return Option.some(ended.count > 0);
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to record the conversion choice")));
});

export interface ChooseConversionPathOptions {
  readonly paid: Paid;
  readonly peerId: string;
  readonly choice: ConnectConversionChoice;
}

export const chooseConversionPath = Effect.fn("connect.conversion.choosePath")(function* ({
  paid,
  peerId,
  choice,
}: ChooseConversionPathOptions) {
  const analytics = yield* AnalyticsService;

  const peer = yield* loadConvertedPeer(peerId);

  yield* assertWorkspaceAdmin({ paid, organizationId: peer.organizationId });

  const now = new Date(yield* Clock.currentTimeMillis);
  const chatPeer = yield* pipe(
    Option.fromNullable(peer.convertedFromPeer),
    Option.filter(
      (source) =>
        peer.kind === "reintersect" &&
        isLive(peer.status) &&
        isLive(source.status) &&
        Option.exists(Option.fromNullable(peer.transitionEndsAt), (endsAt) => endsAt > now),
    ),
    Option.flatMap(({ id, kind }) =>
      Option.map(Option.liftPredicate(kind, isConnectChatProvider), (provider) => ({
        id,
        provider,
      })),
    ),
    Effect.catchTag("NoSuchElementException", () => new ConnectConversionClosedError()),
  );

  const resolved = yield* resolveChoice({ peerId, chatPeerId: chatPeer.id, choice, now });

  if (Option.isNone(resolved)) return yield* new ConnectConversionClosedError();

  yield* Effect.annotateCurrentSpan({ "connect.connection.id": peer.connectionId, choice });
  yield* analytics
    .sessionFromAuth(paid, { circleId: peer.teamId ?? undefined })
    .capture("connect_conversion_path_chosen", {
      target_connection_id: peer.connectionId,
      provider: chatPeer.provider,
      choice,
      by: "admin",
    });
  yield* scheduleChatConversionNotice({
    provider: chatPeer.provider,
    chatPeerId: chatPeer.id,
    convertedPeerId: peerId,
  }).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule the conversion notice",
      context: { peerId: chatPeer.id, provider: chatPeer.provider },
    }),
    Effect.when(() => choice === "reintersect" && resolved.value),
  );
  yield* retireOriginCallCards({ connectionId: peer.connectionId, originPeerId: peerId }).pipe(
    Effect.when(() => choice === "stay" && resolved.value),
  );

  return { choice };
});
