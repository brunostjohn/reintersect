<script lang="ts">
  import type { CallRelationships } from "$lib/components/calls/relationships/types";
  import type { CallParticipantView, CallViewerKind, CallVoice } from "$lib/components/calls/types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import RelationshipsStoryScope from "$lib/components/calls/relationships/RelationshipsStoryScope.svelte";
  import { provideTileVoices } from "$lib/components/calls/stage/tileVoices.svelte";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import PeopleTab from "./PeopleTab.svelte";

  type PeopleMemory = "facts" | "loading" | "error" | "noFacts" | "localTimeOnly";

  interface Props {
    participants: readonly CallParticipantView[];
    memory?: PeopleMemory;
    viewer?: CallViewerKind;
    width?: number;
    relationships?: CallRelationships | "loading";
    voices?: readonly CallVoice[];
  }

  const {
    participants,
    memory = "facts",
    viewer = "member",
    width = 380,
    relationships,
    voices = [],
  }: Props = $props();

  provideTileVoices(() => ({ voices, transcript: [] }));

  const queryClient = new QueryClient();

  const HOUR_MS = 3_600_000;
  const viewerTimeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const awayTimeZone = viewerTimeZone === "Asia/Tokyo" ? "America/Los_Angeles" : "Asia/Tokyo";

  const FACTS: Record<string, readonly string[]> = {
    "story-1": [
      "Owns the pricing page and keeps the plan copy in step with billing",
      "Prefers async reviews, answers overnight from Tokyo",
      "Promised the partner brief to Northwind this week",
    ],
    "story-2": ["Runs the Granola import and knows its rate limits"],
  };

  const factsFor = (memberId: string) =>
    memory === "facts"
      ? (FACTS[memberId] ?? []).map((text, index) => ({
          id: `${memberId}-fact-${index}`,
          text,
          createdAt: Date.now() - (index + 1) * 26 * HOUR_MS,
        }))
      : [];

  const timeZoneFor = (memberId: string) =>
    memberId === "story-1" && (memory === "facts" || memory === "localTimeOnly")
      ? awayTimeZone
      : viewerTimeZone;

  const details = () => {
    if (memory === "loading") return UNKNOWN;
    if (memory === "error") return ERRORED;

    return COMPLETE;
  };

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (memory === "loading" || memory === "error") {
      return { current: undefined, details: details() };
    }

    switch (queryName) {
      case "people.person": {
        const { memberId } = args as { memberId: string };

        return {
          current: { id: memberId, timeZone: timeZoneFor(memberId), user: null },
          details: COMPLETE,
        };
      }
      case "memories.entityFacts":
        return { current: factsFor((args as { id: string }).id), details: COMPLETE };
      default:
        return { current: undefined, details: COMPLETE };
    }
  };

  setIsPhoneContext();
  setStoryZero(viewFor);
</script>

{#snippet tab()}
  <PeopleTab
    {participants}
    {viewer}
    pinnedIdentity={null}
    presenterIdentity={null}
    onPin={() => undefined}
  />
{/snippet}

<QueryClientProvider client={queryClient}>
  <div style:width="{width}px">
    <CallStoryFrame class="h-[480px] w-full overflow-y-auto border-r border-border/70">
      {#if relationships === undefined}
        {@render tab()}
      {:else}
        <RelationshipsStoryScope {relationships}>{@render tab()}</RelationshipsStoryScope>
      {/if}
    </CallStoryFrame>
  </div>
</QueryClientProvider>
