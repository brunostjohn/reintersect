<script lang="ts">
  import type { SlackImportRow } from "$lib/components/slackImport/types";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import SlackImportHomeCard from "./SlackImportHomeCard.svelte";
  import { useSlackImportHome } from "./slackImportHome.svelte";

  type StoryZeroState = "loading" | "error" | "ready";

  interface StoryCircle {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly emoji: string;
  }

  interface Props {
    row?: SlackImportRow | null;
    circles?: ReadonlyArray<StoryCircle>;
    zero?: StoryZeroState;
  }

  const { row = null, circles = [], zero = "ready" }: Props = $props();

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

  const home = useSlackImportHome();
</script>

<div class="w-full max-w-2xl bg-background p-4 text-foreground">
  <SlackImportHomeCard {home} standalone />
</div>
