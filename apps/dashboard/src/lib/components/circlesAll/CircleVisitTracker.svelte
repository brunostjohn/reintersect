<script lang="ts">
  import { mutators, queries } from "@reintersect/zero";
  import { CIRCLE_VISIT_THROTTLE } from "@reintersect/zero/mutations";
  import { Duration } from "effect";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const meQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: slug }));
  const markVisited = useZeroMutation(() => ({ mutator: mutators.circleMembership.markVisited }));
  const throttle = Duration.toMillis(CIRCLE_VISIT_THROTTLE);
  const attempts = new Map<string, number>();

  $effect(() => {
    const membership = meQuery.current;

    if (membership === undefined || membership.disabled) return;

    const now = Date.now();
    const lastSeen = Math.max(membership.lastVisitedAt ?? 0, attempts.get(membership.teamId) ?? 0);

    if (now - lastSeen < throttle) return;

    attempts.set(membership.teamId, now);
    void markVisited.mutate({ teamId: membership.teamId });
  });
</script>
