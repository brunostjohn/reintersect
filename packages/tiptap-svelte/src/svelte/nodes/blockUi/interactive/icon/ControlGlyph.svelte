<script lang="ts">
  import type { IconName } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { ActionFeedbackStatus } from "@reintersect/ui/useActionFeedback";
  import Check from "@lucide/svelte/icons/check";
  import X from "@lucide/svelte/icons/x";
  import BlockUiSpinner from "#svelte/nodes/blockUi/frame/spinner/BlockUiSpinner.svelte";
  import BlockUiIcon from "./BlockUiIcon.svelte";

  interface Props {
    busy: boolean;
    copy?: ActionFeedbackStatus;
    icon?: IconName | undefined;
  }

  const { busy, copy = "idle", icon }: Props = $props();
</script>

{#if busy}
  <BlockUiSpinner />
{:else if copy === "completed"}
  <Check aria-hidden="true" />
{:else if copy === "failed"}
  <X aria-hidden="true" />
{:else if icon}
  <BlockUiIcon name={icon} />
{/if}
