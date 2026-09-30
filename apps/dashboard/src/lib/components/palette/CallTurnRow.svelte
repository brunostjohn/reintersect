<script lang="ts">
  import type { CallSummaryDocumentKind } from "@reintersect/effect/types";
  import type { Component } from "svelte";
  import type { CallTurnSearchResult, SearchResult } from "$lib/search/types";
  import Activity from "@lucide/svelte/icons/activity";
  import AudioLines from "@lucide/svelte/icons/audio-lines";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import GraduationCap from "@lucide/svelte/icons/graduation-cap";
  import Handshake from "@lucide/svelte/icons/handshake";
  import Hash from "@lucide/svelte/icons/hash";
  import Lightbulb from "@lucide/svelte/icons/lightbulb";
  import ListTodo from "@lucide/svelte/icons/list-todo";
  import Megaphone from "@lucide/svelte/icons/megaphone";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import Pin from "@lucide/svelte/icons/pin";
  import Quote from "@lucide/svelte/icons/quote";
  import ScrollText from "@lucide/svelte/icons/scroll-text";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Match } from "effect";
  import { useAgentNoun } from "$lib/preferences";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: CallTurnSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  interface SummaryItemDisplay {
    readonly icon: Component;
    readonly label: () => string;
  }

  const SUMMARY_ITEMS: Record<CallSummaryDocumentKind, SummaryItemDisplay> = {
    overview: { icon: ScrollText, label: m.palette_row_call_summary_overview },
    nextStep: { icon: ListTodo, label: m.palette_row_call_summary_next_step },
    point: { icon: Pin, label: m.palette_row_call_summary_point },
    agreement: { icon: Handshake, label: m.palette_row_call_summary_agreement },
    question: { icon: CircleHelp, label: m.palette_row_call_summary_question },
    figure: { icon: Hash, label: m.palette_row_call_summary_figure },
    claim: { icon: Megaphone, label: m.palette_row_call_summary_claim },
    concern: { icon: TriangleAlert, label: m.palette_row_call_summary_concern },
    idea: { icon: Lightbulb, label: m.palette_row_call_summary_idea },
    lesson: { icon: GraduationCap, label: m.palette_row_call_summary_lesson },
    update: { icon: Activity, label: m.palette_row_call_summary_update },
    quote: { icon: Quote, label: m.palette_row_call_summary_quote },
  };

  const { result, onSelect }: Props = $props();

  const agentNoun = useAgentNoun();
  const display = $derived(
    Match.value(result.moment).pipe(
      Match.discriminatorsExhaustive("part")({
        turn: ({ speaker }) => ({
          icon: AudioLines,
          heading: speaker ?? agentNoun.title,
          inChat: false,
        }),
        chat: ({ author }) => ({
          icon: MessageSquareText,
          heading: author ?? agentNoun.title,
          inChat: true,
        }),
        summary: ({ summaryKind }) => ({
          icon: SUMMARY_ITEMS[summaryKind].icon,
          heading: SUMMARY_ITEMS[summaryKind].label(),
          inChat: false,
        }),
      }),
    ),
  );
  const line = $derived(result.snippet ?? [{ text: result.title, highlighted: false }]);
  const saidAt = $derived(new Date(result.saidAt));
  const saidAtLabel = $derived(
    saidAt.toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }),
  );
</script>

<PaletteRow {result} {onSelect}>
  {#snippet leading()}
    <display.icon aria-hidden="true" />
  {/snippet}

  {#snippet title()}
    <span>{display.heading}</span>
    <span class="font-normal text-muted-foreground"><SnippetText tokens={line} /></span>
  {/snippet}

  {#snippet context()}
    {result.callTitle}
    {#if display.inChat}
      <span aria-hidden="true">·</span>
      {m.palette_row_call_chat()}
    {/if}
    {#if result.circleName}
      <span aria-hidden="true">·</span>
      {result.circleName}
    {/if}
    <span aria-hidden="true">·</span>
    <time datetime={saidAt.toISOString()}>{saidAtLabel}</time>
  {/snippet}
</PaletteRow>
