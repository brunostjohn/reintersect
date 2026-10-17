import type { QueryResultType } from "@reintersect/database/zero";
import { queries, WORKSPACE_MEMBERS_PAGE_SIZE } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Array } from "effect";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useMe } from "@/hooks/useMe";
import { addMemberCandidates } from "./addMemberCandidates";

const CANDIDATE_FILL_MIN = 20;

const NO_ROWS: ReadonlyArray<AddMemberCandidate> = [];

export type AddMemberCandidate = QueryResultType<typeof queries.orgs.orgMembers>[number];

interface AddMemberCandidatesOptions {
  readonly circleSlug: string | undefined;
  readonly memberOfCircleSlug: string | undefined;
  readonly excludedMemberIds: ReadonlySet<string>;
  readonly search: string;
}

export const useAddMemberCandidates = ({
  circleSlug,
  memberOfCircleSlug,
  excludedMemberIds,
  search,
}: AddMemberCandidatesOptions) => {
  const { me } = useMe();
  const term = search.trim().slice(0, SEARCH_TERM_MAX_LENGTH) || undefined;
  const invitable = useGrowPagination({
    pageSize: WORKSPACE_MEMBERS_PAGE_SIZE,
    query: (limit) =>
      circleSlug !== undefined &&
      queries.orgs.circleInviteSearch({ circleSlug, search: term, limit }),
  });
  const workspace = useGrowPagination({
    pageSize: WORKSPACE_MEMBERS_PAGE_SIZE,
    query: (limit) =>
      circleSlug === undefined &&
      queries.orgs.orgMembers({ search: term, inCircleSlug: memberOfCircleSlug, limit }),
  });
  const page = circleSlug === undefined ? workspace : invitable;
  const rows: ReadonlyArray<AddMemberCandidate> =
    circleSlug === undefined
      ? (workspace.rows ?? NO_ROWS)
      : Array.filter(invitable.rows ?? [], (row) => row.teamMember === undefined);
  const candidates = addMemberCandidates({
    rows,
    search,
    myMemberId: me?.id,
    excludedMemberIds,
  });
  const settled = page.details.type === "complete";

  if (settled && !page.growing && !page.exhausted && candidates.length < CANDIDATE_FILL_MIN) {
    page.requestMore();
  }

  return {
    candidates,
    settled,
    growing: page.growing,
    requestMore: page.requestMore,
  };
};
