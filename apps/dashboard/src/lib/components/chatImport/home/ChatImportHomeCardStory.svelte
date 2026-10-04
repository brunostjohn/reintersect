<script lang="ts">
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import ChatImportHomeCard from "./ChatImportHomeCard.svelte";
  import ChatImportSetupSection from "./ChatImportSetupSection.svelte";
  import { useChatImportHome } from "./chatImportHome.svelte";

  type StoryZeroState = "loading" | "error" | "ready";

  type StorySurface = "card" | "setup";

  interface StoryCircle {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly emoji: string;
  }

  interface Props {
    row?: ChatImportRow | null;
    circles?: ReadonlyArray<StoryCircle>;
    zero?: StoryZeroState;
    surface?: StorySurface;
  }

  const { row = null, circles = [], zero = "ready", surface = "card" }: Props = $props();

  const ZERO_MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");

  const details = () => {
    if (zero === "loading") return UNKNOWN;
    if (zero === "error") return ERRORED;

    return COMPLETE;
  };

  setContext(ZERO_MUTATION_REPORTER_KEY, () => undefined);
  setQueryClientContext(new QueryClient({ defaultOptions: { mutations: { retry: false } } }));
  setStoryZero((queryName) => {
    if (queryName === "circles.myCircles") {
      return { current: circles.map((team) => ({ teamId: team.id, team })), details: COMPLETE };
    }

    return { current: zero === "ready" ? row : undefined, details: details() };
  });

  const home = useChatImportHome();
</script>

<div class="w-full max-w-2xl bg-background p-4 text-foreground">
  {#if surface === "setup"}
    <ChatImportSetupSection {home} />
  {:else}
    <ChatImportHomeCard {home} standalone />
  {/if}
</div>
