<script lang="ts">
  import type { PassportState } from "$lib/components/passport/data/types";
  import { m } from "@reintersect/copy/messages";
  import { PassportChrome } from "@reintersect/passport-svelte";
  import { Button } from "@reintersect/ui";
  import { onMount } from "svelte";

  interface Props {
    status: Exclude<PassportState["status"], "ready">;
    onRetry: () => void;
    onClose: () => void;
  }

  const { status, onRetry, onClose }: Props = $props();

  const LOADING_LINE_DELAY_MS = 400;
  const ACTION = "h-8 rounded-full px-4 text-[13px]";

  let lingering = $state(false);

  onMount(() => {
    const timer = setTimeout(() => {
      lingering = true;
    }, LOADING_LINE_DELAY_MS);

    return () => clearTimeout(timer);
  });
</script>

<div class="fixed inset-0 h-dvh bg-background text-foreground @container">
  <PassportChrome mode="status" {onClose} />

  <div
    class="flex h-full flex-col items-center justify-center gap-4 px-[max(16px,6cqw)] text-center"
  >
    <div class="flex max-w-sm flex-col items-center gap-1.5" role="status">
      {#if status === "loading"}
        {#if lingering}
          <p class="font-mono text-[13px] text-muted-foreground">{m.passport_loading()}</p>
        {/if}
      {:else if status === "error"}
        <p class="text-[13px] text-muted-foreground">{m.passport_error()}</p>
      {:else}
        <h1 class="text-[15px] font-medium leading-5">{m.passport_unavailable_title()}</h1>
        <p class="text-balance text-[13px] leading-5 text-muted-foreground">
          {m.passport_unavailable_body()}
        </p>
      {/if}
    </div>

    {#if status === "error"}
      <Button variant="outline" class={ACTION} onclick={onRetry}>
        {m.common_actions_try_again()}
      </Button>
    {:else if status === "unavailable"}
      <Button variant="outline" class={ACTION} onclick={onClose}>
        {m.common_actions_back_to_app()}
      </Button>
    {/if}
  </div>
</div>
