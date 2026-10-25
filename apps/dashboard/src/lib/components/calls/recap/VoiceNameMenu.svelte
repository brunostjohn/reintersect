<script lang="ts">
  import type { WhosThisAction, WhosThisScope } from "$lib/components/persons/types";
  import type { RecapSpeakerName } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Merge from "@lucide/svelte/icons/merge";
  import UserPen from "@lucide/svelte/icons/user-pen";
  import UserRound from "@lucide/svelte/icons/user-round";
  import UserX from "@lucide/svelte/icons/user-x";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, Dropdown, useIsPhone } from "@reintersect/ui";
  import ControlSheetRow from "$lib/components/calls/stage/ControlSheetRow.svelte";
  import { SHEET_SEPARATOR } from "$lib/components/calls/stage/controlStyles";
  import { PersonCardSurface } from "$lib/components/persons";

  interface Props {
    name: string;
    voice: RecapSpeakerName;
    audience?: WhosThisScope | null;
    onaction: (action: WhosThisAction, anchor: HTMLElement) => void;
  }

  const { name, voice, audience = null, onaction }: Props = $props();

  const isPhone = useIsPhone();

  let trigger = $state<HTMLElement | null>(null);
  let chosen = $state.raw<WhosThisAction | null>(null);
  let showCard = $state(false);
  let cardOpen = $state(false);
  let sheetOpen = $state(false);

  const personId = $derived(voice.personId);
  const guest = $derived(voice.target.kind === "callGuest");
  const unnamed = $derived(voice.state === "unnamed");
  const NameIcon = $derived(unnamed ? UserPen : UserX);
  const nameLabel = $derived.by(() => {
    if (!unnamed) return m.calls_recap_voice_not_this_person();

    return guest ? m.calls_recap_guest_whos_this() : m.calls_recap_voice_rename();
  });
  const nameAction = $derived<WhosThisAction>({
    kind: voice.state === "named" ? "relabel" : "label",
    target: voice.target,
    number: voice.number,
  });

  const choose = (action: WhosThisAction) => {
    chosen = action;
  };

  const handOff = () => {
    if (showCard) {
      showCard = false;
      cardOpen = true;
      return true;
    }

    if (chosen === null || trigger === null) return false;

    onaction(chosen, trigger);
    chosen = null;
    return true;
  };

  const handOffFromMenu = (event: Event) => {
    if (handOff()) event.preventDefault();
  };

  const chooseFromSheet = (action: WhosThisAction) => {
    chosen = action;
    sheetOpen = false;
  };

  const aboutFromSheet = () => {
    showCard = true;
    sheetOpen = false;
  };
</script>

{#snippet nameButton(props: Record<string, unknown>)}
  <button
    {...props}
    bind:this={trigger}
    type="button"
    class="-mx-1 inline-flex min-w-0 items-center gap-0.5 rounded-sm px-1 text-[13px] font-medium transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:bg-muted/50"
    aria-label={m.calls_recap_voice_menu_label({ name })}
  >
    <span class="truncate">{name}</span>
    <ChevronDown class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
  </button>
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open={sheetOpen}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render nameButton(props)}
      {/snippet}
    </Drawer.Trigger>

    <Drawer.Content class="max-h-[85dvh]" onClosed={handOff}>
      <Drawer.Title class="px-5 pt-3 pb-1 text-[13px] font-medium [overflow-wrap:anywhere]">
        {name}
      </Drawer.Title>
      <div
        class="min-h-0 overflow-y-auto overscroll-contain px-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <ControlSheetRow
          icon={NameIcon}
          label={nameLabel}
          onclick={() => chooseFromSheet(nameAction)}
        />
        {#if personId !== null && voice.name !== null}
          {@const voiceName = voice.name}
          {#if !guest}
            <ControlSheetRow
              icon={Merge}
              label={m.calls_recap_voice_merge()}
              onclick={() => chooseFromSheet({ kind: "merge", personId, name: voiceName })}
            />
          {/if}
          <hr class={SHEET_SEPARATOR}>
          <ControlSheetRow
            icon={UserRound}
            label={m.people_card_about({ name: voiceName })}
            onclick={aboutFromSheet}
          />
        {/if}
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        {@render nameButton(props)}
      {/snippet}
    </Dropdown.Trigger>

    <Dropdown.Content align="start" class="min-w-48" onCloseAutoFocus={handOffFromMenu}>
      <Dropdown.Item onSelect={() => choose(nameAction)}>
        <NameIcon class="mr-2" />
        {nameLabel}
      </Dropdown.Item>
      {#if personId !== null && voice.name !== null}
        {#if !guest}
          <Dropdown.Item
            onSelect={() => choose({ kind: "merge", personId, name: voice.name ?? name })}
          >
            <Merge class="mr-2" />
            {m.calls_recap_voice_merge()}
          </Dropdown.Item>
        {/if}
        <Dropdown.Separator />
        <Dropdown.Item onSelect={() => (showCard = true)} data-voice-name-about="">
          <UserRound class="mr-2" />
          {m.people_card_about({ name: voice.name })}
        </Dropdown.Item>
      {/if}
    </Dropdown.Content>
  </Dropdown.Root>
{/if}

{#if personId !== null && voice.name !== null}
  <PersonCardSurface
    {personId}
    name={voice.name}
    anchor={trigger}
    bind:open={cardOpen}
    context={{ audience }}
  />
{/if}
