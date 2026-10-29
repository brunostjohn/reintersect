<script lang="ts">
  import type { SearchResult } from "$lib/search/types";
  import ActionRow from "./ActionRow.svelte";
  import AgentChatRow from "./AgentChatRow.svelte";
  import AppObjectRow from "./AppObjectRow.svelte";
  import AskAgentRow from "./AskAgentRow.svelte";
  import CallRow from "./CallRow.svelte";
  import CallTurnRow from "./CallTurnRow.svelte";
  import CircleRow from "./CircleRow.svelte";
  import DecisionRow from "./DecisionRow.svelte";
  import DirectMessageRow from "./DirectMessageRow.svelte";
  import FileRow from "./FileRow.svelte";
  import ImportedMessageRow from "./ImportedMessageRow.svelte";
  import LinkRow from "./LinkRow.svelte";
  import MemberRow from "./MemberRow.svelte";
  import PaletteStoryRow from "./PaletteStoryRow.svelte";
  import PostRow from "./PostRow.svelte";
  import ReplyRow from "./ReplyRow.svelte";

  interface Props {
    result: SearchResult;
    onSelect: (result: SearchResult) => void;
    askDisabled?: boolean;
  }

  const { result, onSelect, askDisabled = false }: Props = $props();
</script>

{#if result.kind === "post"}
  <PostRow {result} {onSelect} />
{:else if result.kind === "reply"}
  <ReplyRow {result} {onSelect} />
{:else if result.kind === "member"}
  <MemberRow {result} {onSelect} />
{:else if result.kind === "circle"}
  <CircleRow {result} {onSelect} />
{:else if result.kind === "decision"}
  <DecisionRow {result} {onSelect} />
{:else if result.kind === "file"}
  <FileRow {result} {onSelect} />
{:else if result.kind === "link"}
  <LinkRow {result} {onSelect} />
{:else if result.kind === "importedMessage"}
  <ImportedMessageRow {result} {onSelect} />
{:else if result.kind === "directMessage"}
  <DirectMessageRow {result} {onSelect} />
{:else if result.kind === "appObject"}
  <AppObjectRow {result} {onSelect} />
{:else if result.kind === "story"}
  <PaletteStoryRow {result} {onSelect} />
{:else if result.kind === "agentConversation"}
  <AgentChatRow {result} {onSelect} />
{:else if result.kind === "call"}
  <CallRow {result} {onSelect} />
{:else if result.kind === "callTurn"}
  <CallTurnRow {result} {onSelect} />
{:else if result.kind === "action"}
  <ActionRow {result} {onSelect} />
{:else}
  <AskAgentRow {result} {onSelect} disabled={askDisabled} />
{/if}
