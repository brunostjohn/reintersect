import type { CircleJoinPolicy, TeamKind } from "@reintersect/effect/schema";
import type { TeamHeadSource, TeamMemberReadStateSource } from "@reintersect/zero/helpers";
import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { isNotificationMuteActive } from "@reintersect/effect/schema";
import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
import { Array, Option, Order, pipe, Record } from "effect";
import { hasUnreadChat } from "$lib/components/circleChat/chatUnread";

export interface CircleTeamInput extends TeamHeadSource {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly description?: string | null;
  readonly visibility: "public" | "private";
  readonly joinPolicy?: CircleJoinPolicy;
  readonly external: boolean;
  readonly kind?: TeamKind;
  readonly messageBoardActivity?: { readonly id: string } | null;
}

export interface CircleMembershipInput extends TeamMemberReadStateSource {
  readonly id: string;
  readonly role: "owner" | "admin" | "member";
  readonly createdAt: number;
  readonly joinedAt?: number | null;
  readonly lastVisitedAt?: number | null;
  readonly pinPosition?: string | null;
  readonly notificationsMutedAt: number | null;
  readonly notificationsMutedUntil: number | null;
  readonly team?: CircleTeamInput | null;
}

export interface WaitingInput {
  readonly teamId: string;
  readonly waitingSince?: number | null;
  readonly card?: { readonly titleText: string } | null;
}

export interface MentionInput {
  readonly createdAt: number;
  readonly deleteKeys: ReadonlyArray<string>;
}

export interface CircleSignal<M extends CircleMembershipInput = CircleMembershipInput> {
  readonly membership: M;
  readonly team: NonNullable<M["team"]>;
  readonly teamId: string;
  readonly joined: boolean;
  readonly pinPosition: string | null;
  readonly muted: boolean;
  readonly waitingCount: number;
  readonly waitingAt: number | null;
  readonly waitingTitle: string | null;
  readonly mentionCount: number;
  readonly mentionAt: number | null;
  readonly unreadCount: number;
  readonly hasNew: boolean;
  readonly lastActivityAt: number | null;
  readonly lastVisitedAt: number | null;
  readonly joinedAt: number;
}

export interface BuildCircleSignalsOptions<M extends CircleMembershipInput> {
  readonly memberships: ReadonlyArray<M>;
  readonly waiting: ReadonlyArray<WaitingInput>;
  readonly mentions: ReadonlyArray<MentionInput>;
  readonly unreadCounts: Readonly<Record<string, number>>;
  readonly chatEnabled: boolean;
  readonly now: number;
}

const TEAM_KEY_PREFIX = "team::";

const ulidTime = (id: string | null | undefined) =>
  pipe(Option.fromNullable(id), Option.filter(isUlid), Option.map(decodeUlidTime));

const isAfter = (latest: string | null | undefined, seen: string | null | undefined) =>
  latest != null && (seen == null || latest > seen);

const NEWEST_WAITING = Order.reverse(
  Order.mapInput(Order.number, ({ waitingSince }: WaitingInput) => waitingSince ?? 0),
);

const latestTime = (times: ReadonlyArray<number | null | undefined>) =>
  pipe(
    Array.filterMap(times, Option.fromNullable),
    Array.match({ onEmpty: () => null, onNonEmpty: (values) => Math.max(...values) }),
  );

export const mentionedTeamIds = ({ deleteKeys }: Pick<MentionInput, "deleteKeys">) =>
  Array.filterMap(deleteKeys, (key) =>
    key.startsWith(TEAM_KEY_PREFIX)
      ? Option.some(key.slice(TEAM_KEY_PREFIX.length))
      : Option.none(),
  );

export const buildCircleSignals = <M extends CircleMembershipInput>({
  memberships,
  waiting,
  mentions,
  unreadCounts,
  chatEnabled,
  now,
}: BuildCircleSignalsOptions<M>): ReadonlyArray<CircleSignal<M>> => {
  const waitingByTeam = Array.groupBy(waiting, ({ teamId }) => teamId);
  const mentionsByTeam = Array.groupBy(
    Array.flatMap(mentions, (mention) =>
      Array.map(mentionedTeamIds(mention), (teamId) => ({ teamId, at: mention.createdAt })),
    ),
    ({ teamId }) => teamId,
  );

  return Array.filterMap(memberships, (membership) =>
    Option.map(Option.fromNullable(membership.team), (team) => {
      const teamWaiting = Record.get(waitingByTeam, team.id).pipe(Option.getOrElse(() => []));
      const teamMentions = Record.get(mentionsByTeam, team.id).pipe(Option.getOrElse(() => []));
      const latestWaiting = Array.head(Array.sort(teamWaiting, NEWEST_WAITING));
      const unreadCount = unreadCounts[team.id] ?? 0;
      const chatSurface = chatEnabled && team.kind === "chat";
      const head = teamHead(team);
      const readState = teamMemberReadState(membership);
      const news = chatSurface
        ? hasUnreadChat({
            latestStreamEntryId: head.latestStreamEntryId,
            chatReadEntryId: readState.chatReadEntryId,
          })
        : isAfter(team.messageBoardActivity?.id, readState.lastSeenActivityId);

      return {
        membership,
        team,
        teamId: team.id,
        joined: membership.joinedAt != null,
        pinPosition: membership.pinPosition ?? null,
        muted: isNotificationMuteActive(membership, now),
        waitingCount: teamWaiting.length,
        waitingAt: Option.getOrNull(
          Option.flatMapNullable(latestWaiting, (row) => row.waitingSince),
        ),
        waitingTitle: Option.getOrNull(
          Option.flatMapNullable(latestWaiting, (row) => row.card?.titleText),
        ),
        mentionCount: teamMentions.length,
        mentionAt: latestTime(Array.map(teamMentions, ({ at }) => at)),
        unreadCount,
        hasNew: unreadCount > 0 || news,
        lastActivityAt: latestTime([
          Option.getOrNull(ulidTime(head.latestStreamEntryId)),
          Option.getOrNull(ulidTime(head.latestActivityId)),
          Option.getOrNull(ulidTime(team.messageBoardActivity?.id)),
        ]),
        lastVisitedAt: membership.lastVisitedAt ?? null,
        joinedAt: membership.joinedAt ?? membership.createdAt,
      };
    }),
  );
};
