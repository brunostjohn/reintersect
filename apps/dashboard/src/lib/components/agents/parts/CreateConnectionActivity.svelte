<script lang="ts">
  import type { PartByType } from "$lib/components/agents/parts/types";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { getConnectionActivity } from "$lib/components/agents/parts/activity";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import {
    internalToolkitSlug,
    presentToolkitSummary,
    toolkitQueryKey,
  } from "$lib/components/connections";
  import { ConnectionsRPCClient, eq } from "$lib/effect";

  interface Props {
    part: PartByType<"tool-createConnection">;
    shimmer: boolean;
  }

  const { part, shimmer }: Props = $props();

  const toolkitSlug = $derived(
    part.state === "input-streaming" ? undefined : part.input?.toolkitSlug,
  );
  const toolkitQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: toolkitQueryKey(toolkitSlug ?? ""),
      enabled: Boolean(toolkitSlug),
      staleTime: Number.POSITIVE_INFINITY,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client
          .GetToolkit({ slug: internalToolkitSlug(toolkitSlug ?? "") })
          .pipe(Effect.map(presentToolkitSummary));
      }),
    }),
  );
  const activity = $derived(getConnectionActivity(part, toolkitQuery.data));
</script>

<PartActivity {activity} {shimmer} />
