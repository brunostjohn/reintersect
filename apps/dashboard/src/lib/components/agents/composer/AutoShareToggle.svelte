<script lang="ts">
  import LockIcon from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { Tooltip } from "@reintersect/ui";

  interface Props {
    circleName: string;
    circleEmoji: string;
    shared: boolean;
    onToggle: () => void;
  }

  const { circleName, circleEmoji, shared, onToggle }: Props = $props();

  const visibleLabel = $derived(shared ? circleName : m.agents_composer_auto_share_private());
  const accessibleLabel = $derived(
    shared
      ? m.agents_composer_auto_share_shared({ circle: circleName })
      : m.agents_composer_auto_share_private(),
  );
  const hint = $derived(
    shared
      ? m.agents_composer_auto_share_shared_hint({ circle: circleName })
      : m.agents_composer_auto_share_private_hint({ circle: circleName }),
  );
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        onclick={onToggle}
        class="inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-2.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @xl:px-4"
      >
        {#if shared}
          <span aria-hidden="true" class="flex size-4 shrink-0 items-center justify-center">
            {circleEmoji}
          </span>
        {:else}
          <LockIcon class="size-4 shrink-0" aria-hidden="true" />
        {/if}
        <span class="sr-only">{accessibleLabel}</span>
        <span aria-hidden="true" class="hidden max-w-28 truncate @xl:inline">{visibleLabel}</span>
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="max-w-64 text-balance">
    <p>{hint}</p>
  </Tooltip.Content>
</Tooltip.Root>
