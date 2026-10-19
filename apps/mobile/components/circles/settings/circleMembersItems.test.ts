/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ChatRosterPeer } from "@/components/connect/chatRoster";
import type { ChatRosterRowInput, ChatRosterSlice, ChatRosterStatus, MemberListRow } from "./types";
import { cardEdge, circleMembersItems, MEMBER_SKELETON_ROWS } from "./circleMembersItems";

const ME = "member-me";

const row = (memberId: string, user = true): MemberListRow => ({
  id: `team-member-${memberId}`,
  memberId,
  role: "member",
  member: user ? { user: { firstName: memberId, lastName: null, email: null } } : null,
});

const peer = (overrides: Partial<ChatRosterPeer> = {}): ChatRosterPeer => ({
  id: "peer-1",
  provider: "slack",
  displayName: "Acme Slack",
  rosterCount: 2,
  syncedAt: 1,
  frozenAt: null,
  live: true,
  ...overrides,
});

const rosterRow = (id: string): ChatRosterRowInput => ({
  id,
  actorId: null,
  displayName: id,
  avatarUrl: null,
});

const slice = (
  overrides: Partial<ChatRosterPeer>,
  result: ChatRosterSlice<ChatRosterRowInput>["result"],
): ChatRosterSlice<ChatRosterRowInput> => ({ peer: peer(overrides), result });

const base = {
  canAddMembers: false,
  self: undefined,
  rows: [],
  myMemberId: ME,
  status: "ready" as const,
  term: "",
  roster: null,
};

const shape = (items: ReturnType<typeof circleMembersItems>) =>
  items.map((item) => ("edge" in item ? `${item.kind}:${item.edge}` : item.kind));

interface NoteCase {
  readonly peer?: Partial<ChatRosterPeer>;
  readonly status: ChatRosterStatus;
  readonly term?: string;
}

const noteOf = ({ peer: overrides = {}, status, term = "" }: NoteCase) =>
  circleMembersItems({
    ...base,
    term,
    roster: [slice(overrides, { rows: [], status })],
  }).flatMap((item) => (item.kind === "rosterNote" ? [item.note.kind] : []));

describe("cardEdge", () => {
  it("marks single, first, middle and last positions", () => {
    expect([cardEdge(0, 1), cardEdge(0, 3), cardEdge(1, 3), cardEdge(2, 3)]).toEqual([
      "only",
      "first",
      "middle",
      "last",
    ]);
  });
});

describe("circleMembersItems", () => {
  it("leads with add members and the pinned self row inside one card", () => {
    const items = circleMembersItems({
      ...base,
      canAddMembers: true,
      self: row(ME),
      rows: [row("ada"), row("grace")],
    });

    expect(shape(items)).toEqual([
      "addMember:first",
      "self:middle",
      "member:middle",
      "member:last",
    ]);
  });

  it("drops rows without a user and flags the viewer when self is not pinned", () => {
    const items = circleMembersItems({
      ...base,
      rows: [row(ME), row("ghost", false), row("ada")],
    });

    expect(items.map((item) => (item.kind === "member" ? [item.key, item.isMe] : []))).toEqual([
      ["member:team-member-member-me", true],
      ["member:team-member-ada", false],
    ]);
  });

  it("shows skeleton rows only while an unsearched first page loads with nothing known", () => {
    const loading = circleMembersItems({ ...base, status: "loading" });
    const withSelf = circleMembersItems({ ...base, status: "loading", self: row(ME) });
    const searching = circleMembersItems({ ...base, status: "loading", term: "ad" });

    expect(loading.filter((item) => item.kind === "memberSkeleton")).toHaveLength(
      MEMBER_SKELETON_ROWS,
    );
    expect(shape(withSelf)).toEqual(["self:only"]);
    expect(searching).toEqual([]);
  });

  it("puts a retryable error row in the card when the first page fails", () => {
    expect(shape(circleMembersItems({ ...base, status: "failed", canAddMembers: true }))).toEqual([
      "addMember:first",
      "membersError:last",
    ]);
  });

  it("explains an empty search below the card", () => {
    const items = circleMembersItems({ ...base, canAddMembers: true, term: "zed" });

    expect(shape(items)).toEqual(["addMember:only", "membersNoMatches"]);
  });

  it("appends a roster section per peer with virtualized member rows", () => {
    const items = circleMembersItems({
      ...base,
      self: row(ME),
      roster: [
        slice({}, { rows: [rosterRow("a"), rosterRow("b")], status: "complete" }),
        slice({ id: "peer-2", frozenAt: 5, live: false }, { rows: [], status: "complete" }),
      ],
    });

    expect(shape(items)).toEqual([
      "self:only",
      "rosterHeader",
      "rosterMember:first",
      "rosterMember:last",
      "rosterHeader",
      "rosterNote",
      "rosterNote",
    ]);
    expect(items.flatMap((item) => (item.kind === "rosterNote" ? [item.note.kind] : []))).toEqual([
      "frozen",
      "empty",
    ]);
  });

  it("picks the roster note from sync, failure, loading and search state", () => {
    expect(noteOf({ peer: { syncedAt: null }, status: "unknown" })).toEqual(["syncing"]);
    expect(noteOf({ peer: { syncedAt: null, live: false }, status: "unknown" })).toEqual([]);
    expect(noteOf({ status: "error" })).toEqual(["failed"]);
    expect(noteOf({ status: "unknown" })).toEqual([]);
    expect(noteOf({ status: "cached" })).toEqual([]);
    expect(noteOf({ status: "cached", term: "ad" })).toEqual([]);
    expect(noteOf({ status: "complete", term: "ad" })).toEqual(["noMatches"]);
  });

  it("keeps cached roster members visible before server confirmation", () => {
    expect(
      shape(
        circleMembersItems({
          ...base,
          roster: [slice({}, { rows: [rosterRow("a")], status: "cached" })],
        }),
      ),
    ).toEqual(["rosterHeader", "rosterMember:only"]);
  });
});
