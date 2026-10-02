<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ALERT_ICON } from "./activity";
  import ChainStep from "./ChainStep.svelte";
  import PartActivity from "./PartActivity.svelte";

  interface Props {
    failed: boolean;
    isLast: boolean;
    onRetry: () => void;
  }

  const { failed, isLast, onRetry }: Props = $props();

  const activity = { icon: ALERT_ICON, label: m.agents_activity_step_detail_failed() };
</script>

{#snippet retry()}
  <button
    type="button"
    class="text-foreground hover:text-foreground/80 shrink-0 text-sm leading-5 underline underline-offset-2"
    onclick={onRetry}
  >
    {m.common_actions_try_again()}
  </button>
{/snippet}

<div role="status">
  {#if failed}
    <ChainStep {isLast}>
      <PartActivity {activity} shimmer={false} suffix={retry} />
    </ChainStep>
  {/if}
</div>
