<script lang="ts">
  import type { ActivityEntry } from "./types";
  import Bot from "@lucide/svelte/icons/bot";
  import { cn } from "@reintersect/ui/utils";
  import ActivityFace from "./ActivityFace.svelte";
  import { REASON_GLYPHS } from "./activityReasons";
  import { agentGlyph } from "./agentGlyph";

  interface Props {
    entry: Pick<ActivityEntry, "reason" | "actor" | "agentKind">;
    class?: string;
  }

  const { entry, class: className }: Props = $props();

  const glyph = $derived(REASON_GLYPHS[entry.reason]);
  const AgentIcon = $derived(agentGlyph(entry.agentKind));
</script>

{#if entry.actor}
  <ActivityFace person={entry.actor} class={className} />
{:else if glyph.icon === Bot}
  <AgentIcon
    class={cn("size-3.5", glyph.tone, className)}
    aria-hidden="true"
    data-agent-glyph={entry.agentKind ?? "reintersect"}
  />
{:else}
  <glyph.icon class={cn("size-3.5", glyph.tone, className)} aria-hidden="true" />
{/if}
