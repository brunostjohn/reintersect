<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { AgentAvailabilityByKind } from "$lib/preferences/types";
  import type { HarnessKind } from "./types";
  import CheckIcon from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu } from "@reintersect/ui";
  import { Array } from "effect";
  import { AGENT_KINDS, agentKindIcon, agentKindName, HARNESS_KINDS } from "./agentKind";

  interface Props {
    selected: ConversationType;
    availability: AgentAvailabilityByKind;
    onSelect: (kind: ConversationType) => void;
    onConnect: (kind: HarnessKind) => void;
  }

  const { selected, availability, onSelect, onConnect }: Props = $props();

  const readyKinds = $derived(Array.filter(AGENT_KINDS, (kind) => availability[kind] === "ready"));
  const connectKinds = $derived(
    Array.filter(HARNESS_KINDS, (kind) => availability[kind] !== "ready"),
  );
</script>

<DropdownContextMenu.RadioGroup value={selected}>
  {#each readyKinds as kind (kind)}
    {@const KindIcon = agentKindIcon(kind)}
    <DropdownContextMenu.RadioItem
      value={kind}
      aria-label={agentKindName(kind)}
      class="gap-2"
      onSelect={() => onSelect(kind)}
    >
      {#snippet children({ checked })}
        <span aria-hidden="true" class="flex shrink-0"><KindIcon class="size-4" /></span>
        <span class="min-w-0 flex-1 truncate">{agentKindName(kind)}</span>
        <CheckIcon class={cn("shrink-0", !checked && "text-transparent")} />
      {/snippet}
    </DropdownContextMenu.RadioItem>
  {/each}
</DropdownContextMenu.RadioGroup>

{#if connectKinds.length > 0}
  <DropdownContextMenu.Separator />
  {#each connectKinds as kind (kind)}
    {@const KindIcon = agentKindIcon(kind)}
    {@const name = agentKindName(kind)}
    {@const reconnect = availability[kind] === "reconnect"}
    <DropdownContextMenu.Item class="gap-2" onSelect={() => onConnect(kind)}>
      <span class="sr-only">
        {reconnect ? m.agents_agent_menu_reconnect({ agent: name }) : m.agents_agent_menu_connect({ agent: name })}
      </span>
      <span aria-hidden="true" class="flex shrink-0 text-muted-foreground">
        <KindIcon class="size-4" />
      </span>
      <span aria-hidden="true" class="min-w-0 flex-1 truncate text-muted-foreground">{name}</span>
      <span aria-hidden="true" class="shrink-0 font-medium text-primary">
        {reconnect ? m.common_actions_reconnect() : m.common_actions_connect()}
      </span>
    </DropdownContextMenu.Item>
  {/each}
{/if}
