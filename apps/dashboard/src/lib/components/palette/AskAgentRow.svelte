<script lang="ts">
  import type { AskAgentSearchResult, SearchResult } from "$lib/search/types";
  import { m } from "@reintersect/copy/messages";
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
      ? m.palette_ask_agent_with_query({ noun: agentNoun.lower, query: result.title })
      : m.palette_new_agent_chat({ noun: agentNoun.lower }),
  );
</script>

{#snippet modelHint()}
  {m.palette_ask_agent_model_hint({ nounTitlePlural: agentNoun.titlePlural })}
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
