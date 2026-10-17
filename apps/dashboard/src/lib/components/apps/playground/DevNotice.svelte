<script lang="ts">
  import type { Component } from "svelte";
  import DevCommand from "./DevCommand.svelte";

  interface Props {
    icon: Component;
    title: string;
    body: string;
    devCommand?: boolean;
    heading?: "h1" | "h2";
  }

  const { icon: Icon, title, body, devCommand = false, heading = "h1" }: Props = $props();
</script>

<div class="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center" role="status">
  <div class="flex size-10 items-center justify-center rounded-full bg-muted" aria-hidden="true">
    <Icon class="size-5 text-muted-foreground" />
  </div>
  <svelte:element this={heading} class="text-balance text-base font-semibold">
    {title}
  </svelte:element>
  <p class="text-pretty text-sm text-muted-foreground">{body}</p>
  {#if devCommand}
    <div class="mt-2 w-full max-w-xs text-start">
      <DevCommand />
    </div>
  {/if}
</div>
