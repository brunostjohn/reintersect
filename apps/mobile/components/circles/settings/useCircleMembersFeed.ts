import type { QueryResultDetails } from "@reintersect/database/zero";
import type { CircleMemberPageRow } from "@reintersect/zero";
import type { ChatRosterRow } from "@/components/connect/ChatRosterSection";
import type { ChatRosterPeer } from "@/components/connect/chatRoster";
import type { ChatRosterResult, MemberListRow } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import {
  CIRCLE_MEMBERS_PAGE_SIZE,
  CONNECT_ROSTER_LIMIT_MAX,
  getCircleMembersPageQuery,
  queries,
} from "@reintersect/zero";
import { Array } from "effect";
import { useState } from "react";
import { ROSTER_PAGE_SIZE } from "@/components/connect/chatRoster";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useMe } from "@/hooks/useMe";
import { circleMembersItems } from "./circleMembersItems";

type RosterResult = ChatRosterResult<ChatRosterRow>;

const NO_ROWS: ReadonlyArray<CircleMemberPageRow> = [];

const UNKNOWN_ROSTER: RosterResult = { rows: [], status: "unknown" };

const sameRoster = (a: RosterResult, b: RosterResult) =>
  a.status === b.status && (a.rows === b.rows || (a.rows.length === 0 && b.rows.length === 0));

const listStatus = (type: QueryResultDetails["type"], count: number) => {
  if (count > 0 || type === "complete") return "ready" as const;

  return type === "error" ? ("failed" as const) : ("loading" as const);
};

interface CircleMembersFeedOptions {
  readonly slug: string;
  readonly term: string;
  readonly ready: boolean;
  readonly canAddMembers: boolean;
  readonly myMemberId: string | undefined;
  readonly peers: ReadonlyArray<ChatRosterPeer>;
}

export const useCircleMembersFeed = ({
  slug,
  term,
  ready,
  canAddMembers,
  myMemberId,
  peers,
}: CircleMembersFeedOptions) => {
  const { me } = useMe();
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const [rosterLimit, setRosterLimit] = useState(ROSTER_PAGE_SIZE);
  const [rosterResults, setRosterResults] = useState<Readonly<Record<string, RosterResult>>>({});
  const pinsSelf = term.length === 0;
  const page = useGrowPagination({
    pageSize: CIRCLE_MEMBERS_PAGE_SIZE,
    query: (limit) =>
      getCircleMembersPageQuery({
        circleSlug: slug,
        search: term || undefined,
        excludeSelf: pinsSelf || undefined,
        dir: "backward",
        limit,
        start: null,
      }),
  });
  const rows = page.rows ?? NO_ROWS;
  const membersDone = page.exhausted || page.details.type === "error";
  const self: MemberListRow | undefined =
    pinsSelf && me?.user != null && membership?.joinedAt != null
      ? { id: membership.id, memberId: me.id, role: membership.role, member: me }
      : undefined;
  const rosterOf = (peer: ChatRosterPeer) => rosterResults[peer.id] ?? UNKNOWN_ROSTER;
  const items = ready
    ? circleMembersItems({
        canAddMembers,
        self,
        rows,
        myMemberId,
        status: listStatus(page.details.type, rows.length),
        term,
        roster: membersDone ? Array.map(peers, (peer) => ({ peer, result: rosterOf(peer) })) : null,
      })
    : [];

  const reportRoster = (peerId: string, result: RosterResult) =>
    setRosterResults((current) => {
      const previous = current[peerId];

      return previous !== undefined && sameRoster(previous, result)
        ? current
        : { ...current, [peerId]: result };
    });

  const onEndReached = () => {
    if (!membersDone) {
      page.requestMore();
      return;
    }
    if (!Array.some(peers, (peer) => rosterOf(peer).rows.length >= rosterLimit)) return;
    setRosterLimit(Math.min(rosterLimit + ROSTER_PAGE_SIZE, CONNECT_ROSTER_LIMIT_MAX));
  };

  const retry = () => {
    if (page.details.type === "error") page.details.retry();
  };

  return {
    items,
    growing: page.growing,
    memberCount: rows.length + (self === undefined ? 0 : 1),
    rosterLimit,
    onEndReached,
    reportRoster,
    retry,
  };
};
