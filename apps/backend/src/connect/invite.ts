import type { ConnectInviteClosedReason, ConnectInviteInfo } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { ConnectInviteInvalidError } from "@reintersect/effect/errors";
import { CONNECT_INVITE_TTL, connectJoinUrl } from "@reintersect/effect/schema";
import {
  connectAvatarPath,
  deriveAvatarKey,
  mintConnectToken,
  shareUrl,
  userDisplayName,
} from "@reintersect/effect/utils";
import { Array, Clock, DateTime, Duration, Effect, Option, pipe, String } from "effect";
import { DbError } from "#errors/index";
import { discordConnectEnabled } from "./flag";
import { workspaceLogoUrl } from "./workspace";

const CONNECT_JOIN_PATHS = ["slack", "discord", "reintersect"] as const;

const USABLE_INVITE_FAILURE = {
  expired: "expired",
  consumed: "consumed",
  revoked: "unknown",
} as const satisfies Record<ConnectInviteClosedReason, ConnectInviteInvalidError["reason"]>;

const dbFailure = (message: string) => () => new DbError({ message });

const invalid = (reason: ConnectInviteInvalidError["reason"]) =>
  new ConnectInviteInvalidError({ reason });

export interface CreateInviteOptions {
  readonly connectionId: string;
  readonly memberId: string | null;
  readonly ttl?: Duration.Duration;
  readonly conversionSourcePeerId?: string | null;
}

export const createInvite = Effect.fn("connect.createInvite")(function* ({
  connectionId,
  memberId,
  ttl = CONNECT_INVITE_TTL,
  conversionSourcePeerId = null,
}: CreateInviteOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const token = mintConnectToken();
  const expiresAt = new Date(now + Duration.toMillis(ttl));

  yield* db.connectInvite
    .create({
      data: {
        id: token,
        connectionId,
        createdByMemberId: memberId,
        expiresAt,
        conversionSourcePeerId,
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to create the connection invite")));

  return { token, expiresAt, url: connectJoinUrl({ shareUrl, token }) };
});

interface InviteState {
  readonly consumedAt: Date | null;
  readonly expiresAt: Date;
}

const assertInviteUsable = (invite: InviteState, now: number) => {
  if (invite.consumedAt !== null) return Effect.fail(invalid("consumed"));
  if (invite.expiresAt.getTime() <= now) return Effect.fail(invalid("expired"));

  return Effect.void;
};

interface InviteStatusOptions<Team extends object> {
  readonly invite: InviteState & { readonly connection: { readonly status: string } };
  readonly hostTeam: Team | null;
  readonly now: number;
}

const closedInvite = (reason: ConnectInviteClosedReason) => ({ _tag: "closed", reason }) as const;

const inviteStatus = <Team extends object>({
  invite,
  hostTeam,
  now,
}: InviteStatusOptions<Team>) => {
  if (invite.connection.status === "revoked" || hostTeam === null) return closedInvite("revoked");
  if (invite.consumedAt !== null) return closedInvite("consumed");
  if (invite.expiresAt.getTime() <= now) return closedInvite("expired");

  return { _tag: "open", hostTeam } as const;
};

const loadInvite = Effect.fn("connect.loadInvite")(function* (token: string) {
  const db = yield* PrismaService;

  const row = yield* db.connectInvite
    .findUnique({
      where: { id: token },
      include: {
        createdByMember: {
          select: {
            id: true,
            user: {
              select: {
                id: true,
                email: true,
                name: true,
                firstName: true,
                lastName: true,
                image: true,
              },
            },
          },
        },
        connection: {
          include: {
            secret: { select: { linkNonce: true } },
            peers: { where: { role: "host" }, include: { team: true, organization: true } },
            createdByMember: {
              select: {
                id: true,
                userId: true,
                organizationId: true,
                user: { select: { id: true, email: true } },
              },
            },
          },
        },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the connection invite")));

  const invite = yield* Option.fromNullable(row).pipe(
    Effect.catchTag("NoSuchElementException", () => invalid("unknown")),
  );
  const hostPeer = yield* Array.head(invite.connection.peers).pipe(
    Effect.catchTag("NoSuchElementException", () => invalid("unknown")),
  );

  yield* Effect.annotateCurrentSpan("connect.connection.id", invite.connectionId);

  const now = yield* Clock.currentTimeMillis;

  return { invite, hostPeer, status: inviteStatus({ invite, hostTeam: hostPeer.team, now }) };
});

interface InviteCreator {
  readonly user: { readonly id: string; readonly email: string };
}

export interface DiscordPathEnabledOptions {
  readonly invite: {
    readonly createdByMember: InviteCreator | null;
    readonly connection: { readonly createdByMember: InviteCreator | null };
  };
  readonly hostPeer: { readonly organizationId: string | null };
}

export const discordPathEnabled = ({ invite, hostPeer }: DiscordPathEnabledOptions) =>
  discordConnectEnabled(
    Option.all({
      org: Option.map(Option.fromNullable(hostPeer.organizationId), (id) => ({ id })),
      user: pipe(
        Option.fromNullable(invite.createdByMember),
        Option.orElse(() => Option.fromNullable(invite.connection.createdByMember)),
        Option.map(({ user }) => user),
      ),
    }),
  );

export const loadUsableInvite = Effect.fn("connect.loadUsableInvite")(function* (token: string) {
  const { invite, hostPeer, status } = yield* loadInvite(token);

  if (status._tag === "closed") return yield* invalid(USABLE_INVITE_FAILURE[status.reason]);

  return { invite, connection: invite.connection, hostPeer, hostTeam: status.hostTeam };
});

interface InviterMember {
  readonly id: string;
  readonly user: {
    readonly name: string | null;
    readonly firstName: string | null;
    readonly lastName: string | null;
    readonly image: string | null;
  } | null;
}

interface InviterOptions {
  readonly member: InviterMember | null;
  readonly linkNonce: string | undefined;
}

interface InviterAvatarOptions {
  readonly actorId: string;
  readonly image: string | null | undefined;
  readonly linkNonce: string | undefined;
}

const inviterAvatarUrl = ({ actorId, image, linkNonce }: InviterAvatarOptions) =>
  pipe(
    Option.fromNullable(image),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.flatMap(() => Option.fromNullable(linkNonce)),
    Option.map((nonce) => connectAvatarPath({ actorId, key: deriveAvatarKey({ nonce, actorId }) })),
    Option.getOrNull,
  );

const inviterOf = ({ member, linkNonce }: InviterOptions) =>
  pipe(
    Option.fromNullable(member),
    Option.flatMap(({ id, user }) =>
      pipe(
        userDisplayName(user, ""),
        Option.liftPredicate(String.isNonEmpty),
        Option.map((name) => ({
          id,
          name,
          avatarUrl: inviterAvatarUrl({ actorId: id, image: user?.image, linkNonce }),
        })),
      ),
    ),
    Option.getOrNull,
  );

export const readInvite = Effect.fn("connect.readInvite")(function* (token: string) {
  const { invite, hostPeer, status } = yield* loadInvite(token);

  const hostWorkspaceLogoUrl = yield* Option.match(Option.fromNullable(hostPeer.organization), {
    onNone: () => Effect.succeed(hostPeer.avatarUrl),
    onSome: ({ logo }) => workspaceLogoUrl(logo),
  });
  const parties = {
    connectionId: invite.connectionId,
    hostOrganizationId: hostPeer.organizationId,
    hostWorkspaceName: hostPeer.organization?.name ?? hostPeer.displayName,
    hostWorkspaceLogoUrl,
    invitedBy: inviterOf({
      member: invite.createdByMember,
      linkNonce: invite.connection.secret?.linkNonce,
    }),
  };

  if (status._tag === "closed") {
    return { _tag: "closed", reason: status.reason, ...parties } satisfies ConnectInviteInfo;
  }

  const discordEnabled = yield* discordPathEnabled({ invite, hostPeer });

  return {
    _tag: "open",
    ...parties,
    circleName: status.hostTeam.name,
    circleEmoji: status.hostTeam.emoji,
    expiresAt: DateTime.unsafeFromDate(invite.expiresAt),
    paths: Array.filter(CONNECT_JOIN_PATHS, (path) => path !== "discord" || discordEnabled),
  } satisfies ConnectInviteInfo;
});

export interface ConsumeInviteOptions {
  readonly token: string;
  readonly peerId: string;
}

export const consumeInvite = Effect.fn("connect.consumeInvite")(function* ({
  token,
  peerId,
}: ConsumeInviteOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const { count } = yield* db.connectInvite
    .updateMany({
      where: { id: token, consumedAt: null, expiresAt: { gt: new Date(now) } },
      data: { consumedAt: new Date(now), consumedByPeerId: peerId },
    })
    .pipe(Effect.mapError(dbFailure("Failed to consume the connection invite")));

  if (count > 0) return;

  const current = yield* db.connectInvite
    .findUnique({ where: { id: token }, select: { consumedAt: true, expiresAt: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the connection invite")));

  const invite = yield* Option.fromNullable(current).pipe(
    Effect.catchTag("NoSuchElementException", () => invalid("unknown")),
  );

  yield* assertInviteUsable(invite, now);

  return yield* invalid("consumed");
});
