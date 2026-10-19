import type { QueryResultDetails } from "@reintersect/database/zero";
import type { MembersCounts } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { getWorkspaceMembersCountQuery, queries } from "@reintersect/zero";

interface LoadedLengthOptions {
  readonly rows: ReadonlyArray<unknown> | undefined;
  readonly detailsType: QueryResultDetails["type"];
}

const loadedLength = ({ rows, detailsType }: LoadedLengthOptions) =>
  detailsType === "complete" || (rows?.length ?? 0) > 0 ? (rows?.length ?? 0) : undefined;

export const useMembersCounts = () => {
  const [all, allDetails] = useQuery(getWorkspaceMembersCountQuery());
  const [admins, adminDetails] = useQuery(getWorkspaceMembersCountQuery("admins"));
  const [members, memberDetails] = useQuery(getWorkspaceMembersCountQuery("members"));
  const [pending, pendingDetails] = useQuery(
    queries.orgs.pendingInvitations({ search: undefined }),
  );

  return {
    all: loadedLength({ rows: all, detailsType: allDetails.type }),
    admins: loadedLength({ rows: admins, detailsType: adminDetails.type }),
    members: loadedLength({ rows: members, detailsType: memberDetails.type }),
    pending: loadedLength({ rows: pending, detailsType: pendingDetails.type }),
  } satisfies MembersCounts;
};
