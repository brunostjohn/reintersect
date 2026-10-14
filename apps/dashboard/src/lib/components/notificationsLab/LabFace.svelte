<script lang="ts">
  import type { LabPerson } from "./types";
  import { cn, FacehashAvatar } from "@reintersect/ui";
  import { agentGlyph } from "$lib/components/activity/agentGlyph";

  interface Props {
    person: LabPerson;
    class?: string;
  }

  const { person, class: className }: Props = $props();

  const AgentIcon = $derived(agentGlyph(person.agent));
</script>

{#if person.kind === "agent"}
  <AgentIcon
    class={cn("size-4 shrink-0 text-foreground/80", className)}
    role="img"
    aria-label={person.name}
    data-agent-glyph={person.agent ?? "reintersect"}
  />
{:else}
  <FacehashAvatar id={person.id} name={person.name} class={cn("size-4", className)} />
{/if}
