<script lang="ts">
  import type { Snippet } from "svelte";
  import type { DiscordJoinInfo } from "./types";
  import JoinMarks from "./JoinMarks.svelte";

  interface Props {
    heading: string;
    description: string;
    invite?: DiscordJoinInfo;
    children?: Snippet;
  }

  const { heading, description, invite, children }: Props = $props();
</script>

<div class="flex flex-col gap-6 text-center">
  {#if invite}
    <JoinMarks {invite} />
  {/if}

  <div class="flex flex-col gap-2">
    <h1 class="text-balance text-xl font-semibold tracking-tight">{heading}</h1>
    <p class="text-pretty text-sm text-muted-foreground">{description}</p>
  </div>

  {@render children?.()}
</div>
