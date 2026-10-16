<script lang="ts">
  import type { IntegrationInsertOutput } from "@reintersect/background-jobs/ai/integrations";
  import type { BlockUiAttribution } from "@reintersect/tiptap-svelte/integrationBlocks";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import SquarePenIcon from "@lucide/svelte/icons/square-pen";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import BlockPreview from "./BlockPreview.svelte";

  const COPIED_MS = 2000;

  interface Props {
    output: Extract<IntegrationInsertOutput, { status: "inserted" }>;
    attribution?: BlockUiAttribution;
    circleName?: string;
    onPost: () => void;
    onCopy: () => Promise<void>;
  }

  const { output, attribution, circleName, onPost, onCopy }: Props = $props();

  let copied = $state(false);

  $effect(() => {
    if (!copied) return;

    const timer = setTimeout(() => (copied = false), COPIED_MS);

    return () => clearTimeout(timer);
  });

  const copy = () =>
    onCopy().then(
      () => {
        copied = true;
      },
      () => {
        toast.error(m.agent_approvals_insert_copy_failed());
      },
    );
</script>

<div class="flex flex-col gap-2.5">
  <BlockPreview
    tree={output.tree}
    fallbackText={output.block.summary}
    {attribution}
    label={m.agent_approvals_insert_preview_label({ blockTitle: output.block.title })}
  />

  <div class="flex flex-wrap items-center gap-2">
    <Button size="sm" class="h-8 max-w-full rounded-full" onclick={onPost}>
      <SquarePenIcon aria-hidden="true" />
      <span class="truncate">
        {circleName === undefined
          ? m.agent_approvals_insert_post_new()
          : m.agent_approvals_insert_post_in({ circleName })}
      </span>
    </Button>
    <Button variant="outline" size="sm" class="h-8 rounded-full" onclick={() => void copy()}>
      {#if copied}
        <CheckIcon aria-hidden="true" />
        {m.common_status_copied()}
      {:else}
        <CopyIcon aria-hidden="true" />
        {m.agent_approvals_insert_copy()}
      {/if}
    </Button>
  </div>
  <span class="sr-only" role="status">{copied ? m.common_status_copied() : ""}</span>
</div>
