<script lang="ts">
  import type { AppInvokedBy } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ReplyLineFrame, {
    REPLY_LINE_JUMP_CLASS,
  } from "$lib/components/circleChat/chat/ReplyLineFrame.svelte";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { ActorAvatar } from "$lib/components/identity";
  import { invocationLabel } from "./appInvocationText";

  interface Props {
    invokedBy: AppInvokedBy;
    class?: string;
  }

  const { invokedBy, class: className }: Props = $props();

  const interaction = useChatInteraction();
  const installed = useIntegrationInstalledApps();

  const label = $derived(
    invocationLabel({
      kind: invokedBy.kind,
      name: invokedBy.name,
      label: invokedBy.label,
      app: installed?.byInstallId(invokedBy.installId) ?? Option.none(),
    }),
  );
  const name = $derived(
    invokedBy.invoker.isViewer ? m.common_labels_you() : invokedBy.invoker.shortName,
  );
  const target = $derived(invokedBy.targetMessageId);
</script>

{#snippet content()}
  <ActorAvatar identity={invokedBy.invoker.identity} sizes="16px" class="size-4 shrink-0" />
  <span class="flex min-w-0 items-baseline gap-1.5">
    <span class="shrink-0 font-medium text-foreground/80">{name}</span>
    <span class="min-w-0 truncate">{m.app_invocations_used_command({ command: label })}</span>
    {#if invokedBy.optionsSummary}
      <span
        class="ml-1 min-w-0 shrink-[100] truncate font-mono text-[11px] leading-4 text-muted-foreground/80"
        data-app-invoked-options=""
      >
        {invokedBy.optionsSummary}
      </span>
    {/if}
  </span>
{/snippet}

<ReplyLineFrame class={className} data-app-invoked-line={invokedBy.invocationId}>
  {#if target}
    <button
      type="button"
      class={REPLY_LINE_JUMP_CLASS}
      aria-label={invokedBy.invoker.isViewer
        ? m.app_invocations_used_jump_own({ action: label })
        : m.app_invocations_used_jump({ name: invokedBy.invoker.shortName, action: label })}
      data-app-invoked-jump={target}
      onclick={() => interaction.revealMessage(target)}
    >
      {@render content()}
    </button>
  {:else}
    <span class="flex min-w-0 items-center gap-1.5">{@render content()}</span>
  {/if}
</ReplyLineFrame>
