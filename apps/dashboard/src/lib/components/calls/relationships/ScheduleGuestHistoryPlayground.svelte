<script lang="ts">
  import type { CircleRelationshipsSource } from "./types";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import ScheduleGuestHistory from "./ScheduleGuestHistory.svelte";

  interface Props {
    source: CircleRelationshipsSource;
    emails: readonly string[];
  }

  const { source, emails }: Props = $props();

  const queryClient = new QueryClient();
</script>

<QueryClientProvider client={queryClient}>
  <div class="w-[30rem] max-w-full p-4">
    <ScheduleGuestHistory teamId="team-sales" {emails} enabled {source} />
  </div>
</QueryClientProvider>
