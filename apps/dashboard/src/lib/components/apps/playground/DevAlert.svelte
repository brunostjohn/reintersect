<script lang="ts">
  import type { Component, Snippet } from "svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";

  interface Props {
    title: string;
    icon?: Component;
    children?: Snippet;
  }

  const { title, icon: Icon = CircleAlert, children }: Props = $props();
</script>

<div
  class="flex min-w-0 flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5"
  role="alert"
>
  <div class="flex items-start gap-2">
    <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
      <Icon class="size-4 text-destructive" />
    </span>
    <p class="min-w-0 text-pretty text-[13px] font-medium leading-5">{title}</p>
  </div>
  {#if children}
    <div class="flex min-w-0 flex-col gap-2 ps-6">
      {@render children()}
    </div>
  {/if}
</div>
