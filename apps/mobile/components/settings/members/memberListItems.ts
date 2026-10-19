import type { QueryResultDetails } from "@reintersect/database/zero";
import type {
  ErrorListEntry,
  InviteFeedItem,
  InviteListEntry,
  ListLoadState,
  MemberFeedItem,
  MemberListEntry,
  SkeletonListEntry,
  WorkspaceInviteRowData,
  WorkspaceMemberRowData,
} from "./types";
import { Array } from "effect";

export const SKELETON_ROW_LIMIT = 6;

interface ListLoadStateOptions {
  readonly detailsType: QueryResultDetails["type"];
  readonly count: number;
}

export const listLoadState = ({ detailsType, count }: ListLoadStateOptions): ListLoadState => {
  if (count > 0) return "ready";
  if (detailsType === "error") return "failed";

  return detailsType === "complete" ? "ready" : "loading";
};

export const skeletonRowCount = (expected: number | undefined, leading: number) =>
  expected === undefined ? 0 : Math.min(Math.max(expected - leading, 0), SKELETON_ROW_LIMIT);

interface StateEntriesOptions {
  readonly state: ListLoadState;
  readonly skeletons: number;
  readonly errorMessage: string;
}

const stateEntries = ({ state, skeletons, errorMessage }: StateEntriesOptions) => {
  if (state === "failed") {
    return [{ kind: "error", key: "error", message: errorMessage } satisfies ErrorListEntry];
  }
  if (state === "loading" && skeletons > 0) {
    return Array.makeBy(
      skeletons,
      (index): SkeletonListEntry => ({ kind: "skeleton", key: `skeleton-${index}`, index }),
    );
  }

  return [];
};

const memberEntry = (member: WorkspaceMemberRowData, isMe: boolean): MemberListEntry => ({
  kind: "member",
  key: member.id,
  member,
  isMe,
});

interface MemberListItemsOptions {
  readonly self: WorkspaceMemberRowData | undefined;
  readonly rows: ReadonlyArray<WorkspaceMemberRowData>;
  readonly myMemberId: string;
  readonly state: ListLoadState;
  readonly expectedCount: number | undefined;
  readonly errorMessage: string;
}

export const memberListItems = ({
  self,
  rows,
  myMemberId,
  state,
  expectedCount,
  errorMessage,
}: MemberListItemsOptions): ReadonlyArray<MemberFeedItem> => {
  const lead = self === undefined ? [] : [memberEntry(self, true)];
  const members = Array.map(rows, (row) => memberEntry(row, row.id === myMemberId));

  return [
    ...lead,
    ...members,
    ...stateEntries({
      state,
      skeletons: skeletonRowCount(expectedCount, lead.length),
      errorMessage,
    }),
  ];
};

interface InviteListItemsOptions {
  readonly rows: ReadonlyArray<WorkspaceInviteRowData>;
  readonly state: ListLoadState;
  readonly expectedCount: number | undefined;
  readonly errorMessage: string;
}

export const inviteListItems = ({
  rows,
  state,
  expectedCount,
  errorMessage,
}: InviteListItemsOptions): ReadonlyArray<InviteFeedItem> => [
  ...Array.map(
    rows,
    (invitation): InviteListEntry => ({ kind: "invite", key: invitation.id, invitation }),
  ),
  ...stateEntries({ state, skeletons: skeletonRowCount(expectedCount, 0), errorMessage }),
];
