<script lang="ts">
  import type { ComponentProps } from "svelte";
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { CallRelationships } from "$lib/components/calls/relationships/types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import RelationshipsStoryScope from "$lib/components/calls/relationships/RelationshipsStoryScope.svelte";
  import PeopleTab from "./PeopleTab.svelte";

  type PeopleTabProps = ComponentProps<typeof PeopleTab>;

  interface Props extends PeopleTabProps {
    zeroView: (queryName: string | undefined, args: unknown) => StoryZeroView;
    relationships?: CallRelationships;
  }

  const { zeroView, relationships, ...props }: Props = $props();

  const queryClient = new QueryClient();

  setIsPhoneContext();
  setStoryZero((queryName, args) => zeroView(queryName, args));
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    {#if relationships}
      <RelationshipsStoryScope {relationships}>
        <PeopleTab {...props} />
      </RelationshipsStoryScope>
    {:else}
      <PeopleTab {...props} />
    {/if}
  </Tooltip.Provider>
</QueryClientProvider>
