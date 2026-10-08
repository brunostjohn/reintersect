import { useQueries } from "@tanstack/react-query";
import { Duration } from "effect";
import { auth } from "@/lib/auth";

const MEMBER_COUNT_STALE = Duration.minutes(5);

export const useOrgMemberCounts = (organizationIds: readonly string[]) =>
  useQueries({
    queries: organizationIds.map((organizationId) => ({
      queryKey: ["orgMemberCount", organizationId],
      staleTime: Duration.toMillis(MEMBER_COUNT_STALE),
      retry: false,
      queryFn: async () => {
        const { data, error } = await auth.organization.listMembers({
          query: { limit: 1, organizationId },
        });
        if (error) throw error;
        return data.total;
      },
    })),
    combine: (results) =>
      new Map(
        organizationIds.map((organizationId, index) => [organizationId, results[index]?.data]),
      ),
  });
