import type {
  InviteDeepLinkParam,
  InviteTarget,
  MembersCounts,
  SearchParamValue,
  WorkspaceMembersFilter,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { MEMBER_COUNT_LIMIT } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array, Option, Schema } from "effect";

const CAPPED_COUNT_LABEL = "99+";

export const WORKSPACE_MEMBERS_FILTERS = [
  "admins",
  "members",
  "pending",
] as const satisfies ReadonlyArray<WorkspaceMembersFilter>;

const INVITE_DEEP_LINK_PARAMS = [
  "invite",
  "landing",
  "circle",
] as const satisfies ReadonlyArray<InviteDeepLinkParam>;

const FILTER_LABELS = {
  all: () => m.common_labels_all(),
  admins: () => m.settings_workspace_members_filter_admins(),
  members: () => m.common_labels_members(),
  pending: () => m.settings_workspace_members_filter_pending(),
} satisfies Record<WorkspaceMembersFilter | "all", () => string>;

const decodeFilter = Schema.decodeUnknownOption(Schema.Literal(...WORKSPACE_MEMBERS_FILTERS));

export const firstParam = (value: SearchParamValue) =>
  Option.fromNullable(value).pipe(Option.flatMap((raw) => Array.head(Array.ensure(raw))));

export const parseMembersFilter = (value: SearchParamValue) =>
  firstParam(value).pipe(Option.flatMap(decodeFilter), Option.getOrNull);

export const wantsInviteSheet = (value: SearchParamValue) =>
  firstParam(value).pipe(Option.exists((raw) => raw === "true"));

export const inviteTargetOf = (params: Partial<Record<InviteDeepLinkParam, SearchParamValue>>) =>
  ({
    landingPath: Option.getOrUndefined(firstParam(params.landing)),
    circleId: Option.getOrUndefined(firstParam(params.circle)),
  }) satisfies InviteTarget;

export const pendingInvitesParams = (
  params: Partial<Record<InviteDeepLinkParam, SearchParamValue>>,
) => ({
  filter: "pending",
  ...Object.fromEntries(
    Array.filterMap(INVITE_DEEP_LINK_PARAMS, (key) =>
      firstParam(params[key]).pipe(Option.map((value) => [key, value] as const)),
    ),
  ),
});

export const searchTermOf = (raw: string) => raw.trim().slice(0, SEARCH_TERM_MAX_LENGTH);

export const roleForFilter = (filter: WorkspaceMembersFilter | null) =>
  filter === "admins" || filter === "members" ? filter : undefined;

export const pinsSelf = (filter: WorkspaceMembersFilter | null, term: string) =>
  filter === null && term.length === 0;

export const cappedCount = (length: number | undefined) => {
  if (!length) return undefined;
  if (length >= MEMBER_COUNT_LIMIT) return CAPPED_COUNT_LABEL;

  return String(length);
};

export const filterCount = (filter: WorkspaceMembersFilter | null, counts: MembersCounts) =>
  filter === null ? counts.all : counts[filter];

export const filterLabel = (filter: WorkspaceMembersFilter | null) =>
  FILTER_LABELS[filter ?? "all"]();

interface MembersCountLabelOptions {
  readonly filter: WorkspaceMembersFilter | null;
  readonly length: number | undefined;
  readonly searching: boolean;
}

export const membersCountLabel = ({ filter, length, searching }: MembersCountLabelOptions) => {
  if (searching || length === undefined) return undefined;
  if (filter === "pending") return m.settings_workspace_members_pending_count({ count: length });
  if (length >= MEMBER_COUNT_LIMIT) {
    return m.settings_workspace_members_count_capped({ count: MEMBER_COUNT_LIMIT - 1 });
  }

  return m.settings_workspace_members_count({ count: length });
};

interface MembersFilterItemsOptions {
  readonly selected: WorkspaceMembersFilter | null;
  readonly counts: MembersCounts;
  readonly onSelect: (filter: WorkspaceMembersFilter | null) => void;
}

export const membersFilterItems = ({ selected, counts, onSelect }: MembersFilterItemsOptions) =>
  Array.map([null, ...WORKSPACE_MEMBERS_FILTERS], (filter) => ({
    label: filterLabel(filter),
    subtitle: cappedCount(filterCount(filter, counts)),
    checked: filter === selected,
    onPress: () => onSelect(filter),
  }));
