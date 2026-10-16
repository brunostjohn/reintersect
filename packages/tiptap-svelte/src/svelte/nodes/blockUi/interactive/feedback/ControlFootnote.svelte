<script lang="ts">
  import type { DispatchFeedback } from "./feedback.svelte";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { linkHostname } from "@reintersect/effect/links";
  import { TONE_ROLES } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiGlyph from "#svelte/nodes/blockUi/primitives/BlockUiGlyph.svelte";
  import { TONE_CLASSES } from "#svelte/nodes/blockUi/primitives/tones.ts";

  interface Props {
    feedback?: DispatchFeedback;
    noteId: string;
    reason?: string;
  }

  const { feedback, noteId, reason }: Props = $props();

  const message = $derived(feedback?.message);
  const role = $derived(message?.tone);
  const openUrl = $derived(feedback?.openUrl);
</script>

{#if reason}
  <p id={noteId} class="m-0 mt-2 flex items-start gap-1.5 text-xs leading-[1.4] text-tone-neutral">
    <span class="flex h-[1lh] shrink-0 items-center">
      <Lock class="size-3.5" aria-hidden="true" />
    </span>
    <span class="min-w-0 break-words">{reason}</span>
  </p>
{/if}
{#if feedback}
  <p
    role="status"
    class={cn(
      "m-0 flex items-start gap-1.5 text-xs leading-[1.4]",
      role ? ["mt-2", TONE_CLASSES[role].ink] : "h-0 overflow-hidden",
    )}
  >
    {#if message && role}
      {@const glyph = TONE_ROLES[role].glyph}
      {#if glyph}
        <span class="flex h-[1lh] shrink-0 items-center">
          <BlockUiGlyph name={glyph} class="size-3.5" />
        </span>
      {/if}
      <span class="min-w-0 break-words">{message.text}</span>
    {/if}
  </p>
  {#if openUrl}
    <p class="m-0 mt-2 max-w-full break-all text-xs leading-[1.4]">
      <a href={openUrl} target="_blank" rel="noopener noreferrer">
        <!-- biome-ignore format: a line break here renders a visible space before the icon -->
        {m.integration_blocks_interactive_open_url({ host: linkHostname(openUrl) })}<ExternalLink
          class="ms-1 inline size-3 align-[-0.125em]"
          aria-hidden="true"
        />
      </a>
    </p>
  {/if}
{/if}
