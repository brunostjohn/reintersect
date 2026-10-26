import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, pipe, Schema } from "effect";
import { connectConversionReminderSignals } from "#activity/signals/circleKinds";
import { createNotification } from "#lib/notifications/index";
import { NotificationKeys } from "#notifications/utils";

const WORKFLOW = "connect-conversion-reminder";

const WORKSPACE_ADMIN_ROLES = ["owner", "admin"];

const DAY_MILLIS = Duration.toMillis(Duration.days(1));

const ConnectConversionReminderPayload = Schema.Struct({
  peerId: Schema.String,
  window: Schema.Literal("7d", "1d"),
});

type ConnectConversionReminderPayload = typeof ConnectConversionReminderPayload.Type;

const loadOpenTransition = Effect.fn("ConnectConversionReminderNotification.loadTransition")(
  function* (peerId: string) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const live = { in: [...CONNECT_LIVE_PEER_STATUSES] };
    const peer = yield* db.teamConnectionPeer.findFirst({
      where: {
        id: peerId,
        kind: "reintersect",
        role: "peer",
        status: live,
        transitionEndsAt: { gt: new Date(now) },
        convertedFromPeer: { is: { status: live } },
      },
      select: {
        connectionId: true,
        organizationId: true,
        transitionEndsAt: true,
        team: { select: { id: true, slug: true, name: true, emoji: true } },
        convertedFromPeer: { select: { displayName: true, chatChannelName: true } },
      },
    });

    return pipe(
      Option.fromNullable(peer),
      Option.flatMap(({ connectionId, ...row }) =>
        Option.all({
          organizationId: Option.fromNullable(row.organizationId),
          endsAt: Option.fromNullable(row.transitionEndsAt),
          team: Option.fromNullable(row.team),
          chatPeer: Option.fromNullable(row.convertedFromPeer),
        }).pipe(
          Option.map((known) => ({
            ...known,
            connectionId,
            daysLeft: Math.max(1, Math.ceil((known.endsAt.getTime() - now) / DAY_MILLIS)),
          })),
        ),
      ),
    );
  },
);

export const ConnectConversionReminderNotification = createNotification({
  id: "connect-conversion-reminder",
  activity: connectConversionReminderSignals,
  payload: ConnectConversionReminderPayload,
  membersToNotify: Effect.fn("ConnectConversionReminderNotification.membersToNotify")(function* ({
    peerId,
  }: ConnectConversionReminderPayload) {
    const db = yield* PrismaService;

    const transition = yield* loadOpenTransition(peerId);

    if (Option.isNone(transition)) return [];

    const admins = yield* db.member.findMany({
      where: {
        organizationId: transition.value.organizationId,
        role: { in: WORKSPACE_ADMIN_ROLES },
        deactivated: false,
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });

    return Array.map(admins, ({ id }) => id);
  }),
  create: Effect.fn("ConnectConversionReminderNotification.create")(function* ({
    peerId,
    window,
  }: ConnectConversionReminderPayload) {
    const transition = yield* loadOpenTransition(peerId);

    if (Option.isNone(transition)) return;

    const { connectionId, daysLeft, chatPeer, team } = transition.value;
    const channel = pipe(
      Option.fromNullable(chatPeer.chatChannelName),
      Option.map((name) => m.connect_conversion_transition_channel({ name })),
      Option.getOrElse(() => chatPeer.displayName),
    );

    return {
      tags: ["circles"],
      deleteKeys: [NotificationKeys.team(team.id)],
      readKeys: [NotificationKeys.team(team.id)],
      deduplicationKey: `${WORKFLOW}:${peerId}:${window}`,
      subject: m.connect_conversion_reminder_subject({ count: daysLeft, circle: team.name }),
      body: m.connect_conversion_reminder_body({ circle: team.name, channel }),
      data: {
        circleId: team.id,
        circleName: team.name,
        circleEmoji: team.emoji,
        connectionId,
        peerId,
        window,
        workflow: WORKFLOW,
        tags: ["circles"],
      },
      redirectUrl: `${appUrl}/circles/${team.slug}`,
    };
  }),
});
