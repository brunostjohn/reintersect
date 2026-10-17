import type {
  CardEdge,
  ChatRosterNote,
  ChatRosterRowInput,
  ChatRosterSlice,
  CircleMembersItem,
  MemberListRow,
  MembersListStatus,
} from "./types";
import { Array } from "effect";

export const MEMBER_SKELETON_ROWS = 3;

type CardDraft<T> = (edge: CardEdge) => T;

export const cardEdge = (index: number, count: number): CardEdge => {
  if (count === 1) return "only";
  if (index === 0) return "first";

  return index === count - 1 ? "last" : "middle";
};

const withEdges = <T>(drafts: ReadonlyArray<CardDraft<T>>) =>
  Array.map(drafts, (draft, index) => draft(cardEdge(index, drafts.length)));

const hasUser = (row: MemberListRow) => row.member?.user != null;

interface CircleMembersItemsOptions<R extends MemberListRow, S extends ChatRosterRowInput> {
  readonly canAddMembers: boolean;
  readonly self: MemberListRow | undefined;
  readonly rows: ReadonlyArray<R>;
  readonly myMemberId: string | undefined;
  readonly status: MembersListStatus;
  readonly term: string;
  readonly roster: ReadonlyArray<ChatRosterSlice<S>> | null;
}

type Item<R extends MemberListRow, S extends ChatRosterRowInput> = CircleMembersItem<R, S>;

const stateDrafts = <R extends MemberListRow, S extends ChatRosterRowInput>(
  status: MembersListStatus,
  term: string,
): ReadonlyArray<CardDraft<Item<R, S>>> => {
  if (status === "failed") {
    return [(edge) => ({ kind: "membersError", key: "members-error", edge })];
  }
  if (status === "ready" || term.length > 0) return [];

  return Array.makeBy(
    MEMBER_SKELETON_ROWS,
    (index): CardDraft<Item<R, S>> =>
      (edge) => ({ kind: "memberSkeleton", key: `member-skeleton-${index}`, index, edge }),
  );
};

const memberItems = <R extends MemberListRow, S extends ChatRosterRowInput>({
  canAddMembers,
  self,
  rows,
  myMemberId,
  status,
  term,
}: CircleMembersItemsOptions<R, S>): ReadonlyArray<Item<R, S>> => {
  const add: ReadonlyArray<CardDraft<Item<R, S>>> = canAddMembers
    ? [(edge) => ({ kind: "addMember", key: "add-member", edge })]
    : [];
  const lead = Array.map(
    self === undefined ? [] : [self],
    (row): CardDraft<Item<R, S>> =>
      (edge) => ({ kind: "self", key: "self", row, edge }),
  );
  const members = Array.map(
    Array.filter(rows, hasUser),
    (row): CardDraft<Item<R, S>> =>
      (edge) => ({
        kind: "member",
        key: `member:${row.id}`,
        row,
        isMe: row.memberId === myMemberId,
        edge,
      }),
  );
  const known = lead.length + members.length;
  const states = known > 0 ? [] : stateDrafts<R, S>(status, term);
  const noMatches: ReadonlyArray<Item<R, S>> =
    known === 0 && status === "ready" && term.length > 0
      ? [{ kind: "membersNoMatches", key: "members-no-matches", term }]
      : [];

  return [...withEdges([...add, ...lead, ...members, ...states]), ...noMatches];
};

const rosterNote = <R extends MemberListRow, S extends ChatRosterRowInput>(
  { peer }: ChatRosterSlice<S>,
  note: ChatRosterNote,
): Item<R, S> => ({ kind: "rosterNote", key: `roster:${peer.id}:${note.kind}`, peer, note });

const rosterBody = <R extends MemberListRow, S extends ChatRosterRowInput>(
  slice: ChatRosterSlice<S>,
  term: string,
): ReadonlyArray<Item<R, S>> => {
  const { peer, result } = slice;

  if (peer.syncedAt === null)
    return peer.live ? [rosterNote<R, S>(slice, { kind: "syncing" })] : [];
  if (result.rows.length > 0) {
    return withEdges(
      Array.map(
        result.rows,
        (member): CardDraft<Item<R, S>> =>
          (edge) => ({ kind: "rosterMember", key: `roster:${peer.id}:${member.id}`, member, edge }),
      ),
    );
  }
  if (result.status === "error") return [rosterNote<R, S>(slice, { kind: "failed" })];
  if (result.status !== "complete") return [];
  if (term.length > 0) return [rosterNote<R, S>(slice, { kind: "noMatches", term })];

  return [rosterNote<R, S>(slice, { kind: "empty" })];
};

const rosterItems = <R extends MemberListRow, S extends ChatRosterRowInput>(
  slice: ChatRosterSlice<S>,
  term: string,
): ReadonlyArray<Item<R, S>> => {
  const { peer } = slice;
  const frozen =
    peer.frozenAt === null
      ? []
      : [rosterNote<R, S>(slice, { kind: "frozen", frozenAt: peer.frozenAt })];

  return [
    { kind: "rosterHeader", key: `roster:${peer.id}:header`, peer },
    ...frozen,
    ...rosterBody<R, S>(slice, term),
  ];
};

export const circleMembersItems = <R extends MemberListRow, S extends ChatRosterRowInput>(
  options: CircleMembersItemsOptions<R, S>,
): ReadonlyArray<Item<R, S>> => [
  ...memberItems(options),
  ...Array.flatMap(options.roster ?? [], (slice) => rosterItems<R, S>(slice, options.term)),
];
