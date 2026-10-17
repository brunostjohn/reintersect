import type { MemberNameParts } from "@/lib/people";
import { Array } from "effect";
import { memberDisplayName } from "@/lib/people";

export interface AddMemberCandidateRow {
  readonly id: string;
  readonly user?: (MemberNameParts & { readonly email?: string | null }) | null;
}

interface AddMemberCandidatesOptions<C extends AddMemberCandidateRow> {
  readonly rows: ReadonlyArray<C>;
  readonly search: string;
  readonly myMemberId: string | undefined;
  readonly excludedMemberIds: ReadonlySet<string>;
}

const matchesExactly = (candidate: AddMemberCandidateRow, query: string) =>
  query !== "" &&
  (memberDisplayName(candidate.user).toLocaleLowerCase() === query ||
    candidate.user?.email?.toLocaleLowerCase() === query);

export const addMemberCandidates = <C extends AddMemberCandidateRow>({
  rows,
  search,
  myMemberId,
  excludedMemberIds,
}: AddMemberCandidatesOptions<C>) => {
  const query = search.trim().toLocaleLowerCase();
  const eligible = Array.filter(
    rows,
    (row) => row.user != null && row.id !== myMemberId && !excludedMemberIds.has(row.id),
  );
  const [rest, exact] = Array.partition(eligible, (row) => matchesExactly(row, query));

  return [...exact, ...rest];
};
