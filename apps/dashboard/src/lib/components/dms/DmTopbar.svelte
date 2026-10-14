<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { DmContextToggleState } from "$lib/components/dms/context/types";
  import PanelToggleButton from "$lib/components/agents/panel/PanelToggleButton.svelte";
  import { DmWaitingChip } from "$lib/components/dms/context";
  import { MOBILE_ACTION_CLASS } from "$lib/components/mobileTopbar";
  import DmTopbarMenu from "./DmTopbarMenu.svelte";
  import MessagePartner from "./MessagePartner.svelte";

  interface Props {
    partnerId: string;
    placement: "page" | "phone";
    context?: DmContextToggleState;
    toggleIntent?: Attachment<HTMLElement>;
  }

  const { partnerId, placement, context, toggleIntent }: Props = $props();

  const reserveToggleSpace = $derived(
    placement === "page" && context !== undefined && !context.open,
  );
</script>

{#snippet waitingChip()}
  <DmWaitingChip {partnerId} />
{/snippet}

{#snippet actions()}
  {#if placement === "phone"}
    <DmTopbarMenu {partnerId} class={MOBILE_ACTION_CLASS} />
    {#if context}
      <PanelToggleButton
        panel={context}
        class={MOBILE_ACTION_CLASS}
        data-dm-context-toggle=""
        {@attach toggleIntent}
      />
    {/if}
  {:else}
    <div
      class="flex items-center motion-reduce:transition-none"
      style:padding-right={reserveToggleSpace ? "2.25rem" : "0px"}
      style:transition={reserveToggleSpace
        ? "padding-right 180ms cubic-bezier(0.65, 0, 0.35, 1)"
        : "padding-right 220ms cubic-bezier(0.33, 1, 0.68, 1)"}
    >
      <DmTopbarMenu {partnerId} />
    </div>
  {/if}
{/snippet}

{#snippet partner()}
  <MessagePartner
    memberId={partnerId}
    afterName={context ? waitingChip : undefined}
    trailing={actions}
  />
{/snippet}

{#if placement === "phone"}
  {@render partner()}
{:else}
  <header
    data-desktop-titlebar-controls
    data-dm-topbar="page"
    class="relative z-20 flex h-12 shrink-0 items-center border-b border-border/70 bg-background px-3"
  >
    {@render partner()}
  </header>
{/if}
