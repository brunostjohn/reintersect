<script lang="ts">
  import type { DealtStarter } from "./engine";
  import Shuffle from "@lucide/svelte/icons/shuffle";
  import { m } from "@reintersect/copy/messages";
  import { resolve } from "$app/paths";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";
  import StarterCard from "./StarterCard.svelte";

  interface Props {
    starters: ReadonlyArray<DealtStarter>;
    dealKey: string;
    alone: boolean;
    githubHint: "connect" | "ask" | undefined;
    onPick: (starter: DealtStarter) => void;
    onDismiss: (starter: DealtStarter) => void;
    onShuffle: () => void;
  }

  const { starters, dealKey, alone, githubHint, onPick, onDismiss, onShuffle }: Props = $props();

  const agentNoun = useAgentNoun();

  const heading = $derived(
    alone ? m.agents_starter_heading_alone() : m.agents_starter_heading_with_continuity(),
  );
</script>

<section class="flex flex-col gap-3">
  <div class="flex items-baseline justify-between gap-4 px-1">
    <h2 class="text-[13px] font-medium text-muted-foreground">{heading}</h2>
    <button
      type="button"
      class="inline-flex items-center gap-1.5 rounded-sm text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      onclick={onShuffle}
      {...testIdProps("agentStarterShuffle")}
    >
      <Shuffle class="size-3.5" />
      <span>{m.agents_starter_shuffle()}</span>
    </button>
  </div>

  {#key dealKey}
    {#if starters.length > 0}
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {#each starters as starter, index (starter.key)}
          <div
            class="flex min-w-0 motion-reduce:animate-none animate-message-reveal"
            style:animation-delay="{index * 40}ms"
          >
            <StarterCard {starter} {onPick} {onDismiss} />
          </div>
        {/each}
      </div>
    {:else}
      <p class="px-1 text-[13px] text-muted-foreground">
        {m.agents_starter_exhausted()}
      </p>
    {/if}
  {/key}

  {#if githubHint === "connect"}
    <p class="px-1 text-[13px] text-muted-foreground">
      <a
        href={resolve("/settings/workspace/integrations")}
        class="underline underline-offset-4 transition-colors hover:text-foreground"
      >
        {m.common_actions_connect_github()}
      </a>
      {m.agents_starter_github_connect_suffix({ noun: agentNoun.lower })}
    </p>
  {:else if githubHint === "ask"}
    <p class="px-1 text-[13px] text-muted-foreground">
      {m.agents_starter_github_ask_admin({ nounPlural: agentNoun.lowerPlural })}
    </p>
  {/if}
</section>
