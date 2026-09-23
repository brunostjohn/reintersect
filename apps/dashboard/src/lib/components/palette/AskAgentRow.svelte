<script lang="ts">
  import type { AskAgentSearchResult, SearchResult } from "$lib/search/types";
  import { BlobatarAvatar, Command } from "@reintersect/ui";
  import { formatForDisplay } from "@tanstack/svelte-hotkeys";
  import { useAgentNoun } from "$lib/preferences";
  import PaletteRow from "./PaletteRow.svelte";

  interface Props {
    result: AskAgentSearchResult;
    onSelect: (result: SearchResult) => void;
    disabled?: boolean;
  }

  const { result, onSelect, disabled = false }: Props = $props();

  const agentNoun = useAgentNoun();
  const heading = $derived(
    result.title.length > 0
      ? `Ask the ${agentNoun.lower}: “${result.title}”`
      : `New ${agentNoun.lower} chat`,
  );
</script>

{#snippet modelHint()}
  Connect a model in Settings → {agentNoun.titlePlural}
{/snippet}

<PaletteRow
  {result}
  {onSelect}
  {disabled}
  framed={false}
  context={disabled ? modelHint : undefined}
>
  {#snippet leading()}
    <BlobatarAvatar id="ask-the-agent" animate="hover" class="size-8 [&_svg]:!size-full" />
  {/snippet}

  {#snippet title()}
    {heading}
  {/snippet}

  {#snippet trailing()}
    <Command.Shortcut class="shrink-0 tracking-normal"
      >{formatForDisplay("Mod+Enter")}</Command.Shortcut
    >
  {/snippet}
</PaletteRow>
