<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { memberPresence } from "@reintersect/zero/helpers";
  import { Array } from "effect";
  import { onDestroy } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { useStartupIdle } from "$lib/hooks/useStartupIdle.svelte";
  import { usePresenceDirectory } from "./context";

  const auth = useAuthContext();
  const directory = usePresenceDirectory();
  const startupIdle = useStartupIdle();
  const meQuery = useZeroQuery(() => queries.people.meMember());
  const statusesQuery = useZeroQuery(() =>
    startupIdle.current ? queries.people.memberStatuses() : undefined,
  );

  onDestroy(
    directory.connect(() => ({
      rows: Array.map(
        [...Array.fromNullable(meQuery.current), ...(statusesQuery.current ?? [])],
        (member) => ({
          id: member.id,
          dndCallsRing: member.dndCallsRing,
          ...memberPresence(member),
        }),
      ),
      selfMemberId: auth.memberId,
    })),
  );
</script>
